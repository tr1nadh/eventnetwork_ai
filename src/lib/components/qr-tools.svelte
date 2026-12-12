<script>
  import { onDestroy, tick } from 'svelte';
  import { browser } from '$app/environment';
  import { goto } from '$app/navigation';
  import { createSupabaseBrowserClient } from '$lib/supabase/client';
  import { Camera, LoaderCircle, ScanLine, QrCode } from '@lucide/svelte';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import { Button } from '$lib/components/ui/button/index.js';
  import { toast } from '$lib/components/ui/sonner/index.js';

  export let userId;
  let cardId;
  let removeListener;
  let openingChat = false;

  function watchScans(active, id) {
    removeListener?.();
    removeListener = undefined;
    if (!active || !id) return;
    const db = createSupabaseBrowserClient();
    const channel = db.channel('qr-' + id)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'connections',
        filter: 'receiver_network_card_id=eq.' + id
      }, ({ new: row }) => {
        if (opened && mode === 'share' && row.receiver_user_id === userId && row.status === 'accepted') {
          openChat(row.id);
        }
      }).subscribe();
    removeListener = () => db.removeChannel(channel);
  }

  $: if (browser) watchScans(opened && mode === 'share', cardId);

  async function openChat(id) {
    if (openingChat) return;
    openingChat = true;
    close();
    try {
      await goto('/connections?chat=' + encodeURIComponent(id));
    } finally {
      openingChat = false;
    }
  }

  let qrDataUrl = '';
  let qrExpiresAt = 0;
  let qrSecondsLeft = 0;
  let qrCountdownInterval;
  let opened = false;
  let mode = 'share';
  let generation = 0;
  let qrError = '';
  let result = '';
  let touchStart;
  let generatingQr = false;
  let scanningQr = false;
  let nativeQrInput;

  export function open() {
    opened = true;
    showCode();
  }

  function close() {
    opened = false;
    cardId = undefined;
    generation++;
    generatingQr = false;
    scanningQr = false;
    qrDataUrl = '';
    qrExpiresAt = 0;
    stopLiveScanner();
    clearInterval(qrCountdownInterval);
  }

  function showCode() {
    stopLiveScanner();
    scanningQr = false;
    mode = 'share';
    if (qrExpiresAt <= Date.now()) startSharing();
  }

  async function connect(rawValue) {
    const url = new URL(rawValue, window.location.origin);
    const token = url.searchParams.get('token');
    if (url.pathname !== '/network-card/scan' || !token) {
      throw new Error('Scan an Evenai connection QR code.');
    }
    stopLiveScanner();
    scanningQr = false;
    mode = 'connecting';
    const version = scannerVersion;
    try {
      const response = await fetch('/api/network-cards/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not make this connection.');
      if (version !== scannerVersion) return;
      if (!body.connection?.id || body.connection.status !== 'accepted') throw new Error('Chat is unavailable for this connection.');
      await openChat(body.connection.id);
    } catch (error) {
      if (version !== scannerVersion) return;
      result = error.message || 'Could not make this connection.';
      mode = 'error';
    }
  }

  $: if (browser) syncQrCountdown(opened && mode === "share", qrExpiresAt);
  $: qrCountdown = `${Math.floor(qrSecondsLeft / 60)}:${String(qrSecondsLeft % 60).padStart(2, '0')}`;
  let liveScannerOpen = false;
  let liveScannerStarting = false;
  let liveScannerError = '';
  let liveScannerVideo;
  let liveScannerStream;
  let liveScannerCanvas;
  let liveScanTimer;
  let liveScanBusy = false;
  let liveScanStatus = 'searching';
  let zxingReaderPromise;

  const scannerOptions = {
    formats: ['QRCode'],
    maxNumberOfSymbols: 1,
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    tryDownscale: true,
    tryDenoise: true
  };

  function useNativeQrCamera() {
    stopLiveScanner();
    nativeQrInput?.click();
  }

  async function getZxingReader() {
    // ZXing uses browser/WASM APIs. Load it only after a scan is requested so
    // this page can render safely in the serverless SSR runtime.
    if (!zxingReaderPromise) {
      zxingReaderPromise = Promise.all([
        import('zxing-wasm/reader'),
        import('zxing-wasm/reader/zxing_reader.wasm?url')
      ]).then(async ([reader, wasm]) => {
        await reader.prepareZXingModule({
          overrides: {
            locateFile: (path) => path.endsWith('.wasm') ? wasm.default : path
          },
          fireImmediately: true
        });
        return reader;
      }).catch(error => {
        zxingReaderPromise = undefined;
        throw error;
      });
    }
    return zxingReaderPromise;
  }

  async function scanNativeQrImage(event) {
    const image = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!image) return;

    const version = scannerVersion;
    scanningQr = true;
    try {
      const { readBarcodes } = await getZxingReader();
      const results = await readBarcodes(image, scannerOptions);
      const rawValue = results[0]?.text;
      if (!rawValue) throw new Error('No QR code was found in the captured image. Try again with a closer, sharper image.');
      if (version === scannerVersion) await connect(rawValue);
    } catch (error) {
      if (version === scannerVersion) toast.error(error.message || 'Could not scan the captured image.');
    } finally {
      if (version === scannerVersion) scanningQr = false;
    }
  }

  async function startSharing() {
    if (generatingQr) return;
    const request = ++generation;
    generatingQr = true;
    qrError = '';
    qrDataUrl = '';
    qrExpiresAt = 0;
    try {
      const res = await fetch('/api/network-cards/share-token', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not create a temporary QR code.');
      const url = `${window.location.origin}/network-card/scan?token=${encodeURIComponent(body.token)}`;
      const { default: QRCode } = await import("qrcode");
      const image = await QRCode.toDataURL(url, { width: 512, margin: 2, errorCorrectionLevel: 'H', color: { dark: '#000000', light: '#ffffff' } });
      if (request !== generation) return;
      if (!(Date.parse(body.expiresAt) > Date.now())) throw new Error('QR code expired. Try again.');
      cardId = body.cardId;
      qrDataUrl = image;
      qrExpiresAt = Date.parse(body.expiresAt);
    } catch (error) {
      if (request === generation) qrError = error.message || 'Could not create a temporary QR code.';
    } finally {
      if (request === generation) generatingQr = false;
    }
  }

  let scannerVersion = 0;
  function stopLiveScanner() {
    scannerVersion++;
    if (liveScanTimer) window.clearTimeout(liveScanTimer);
    liveScanTimer = undefined;
    liveScannerStream?.getTracks().forEach((track) => track.stop());
    liveScannerStream = undefined;
    liveScannerCanvas = undefined;
    liveScanStatus = 'searching';
    liveScannerOpen = false;
  }

  async function startLiveScanner() {
    mode = 'scan';
    const version = ++scannerVersion;
    liveScannerError = '';
    liveScanStatus = 'searching';
    liveScannerOpen = true;
    liveScannerStarting = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Live camera scanning is unavailable in this browser.');
      await tick();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      if (version !== scannerVersion) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      liveScannerStream = stream;
      liveScannerVideo.srcObject = stream;
      await liveScannerVideo.play();
      if (version !== scannerVersion) return;
      liveScannerCanvas = document.createElement('canvas');
      const { readBarcodes } = await getZxingReader();
      if (version !== scannerVersion) return;
      liveScannerStarting = false;

      const scanFrame = async () => {
        if (version !== scannerVersion || !liveScannerOpen || !liveScannerVideo) return;
        if (!liveScanBusy && liveScannerVideo.videoWidth) {
          liveScanBusy = true;
          try {
            const maxWidth = 960;
            const scale = Math.min(1, maxWidth / liveScannerVideo.videoWidth);
            liveScannerCanvas.width = Math.round(liveScannerVideo.videoWidth * scale);
            liveScannerCanvas.height = Math.round(liveScannerVideo.videoHeight * scale);
            const context = liveScannerCanvas.getContext('2d', { willReadFrequently: true });
            context?.drawImage(liveScannerVideo, 0, 0, liveScannerCanvas.width, liveScannerCanvas.height);
            const image = context?.getImageData(0, 0, liveScannerCanvas.width, liveScannerCanvas.height);
            const results = image ? await readBarcodes(image, scannerOptions) : [];
            if (version !== scannerVersion) return;
            const rawValue = results[0]?.text;
            if (rawValue) {
              try {
                liveScanStatus = 'verifying';
                await new Promise((resolve) => window.setTimeout(resolve, 350));
                if (version === scannerVersion) await connect(rawValue);
                return;
              } catch {
                liveScanStatus = 'searching';
                liveScannerError = 'Scan an Evenai connection QR code.';
              }
            }
          } catch {
            // Continue while autofocus and exposure settle.
          } finally {
            liveScanBusy = false;
          }
        }
        if (version === scannerVersion && liveScannerOpen) liveScanTimer = window.setTimeout(scanFrame, 150);
      };
      scanFrame();
    } catch (error) {
      if (version !== scannerVersion) return;
      liveScannerStarting = false;
      liveScannerError = error.message || 'Could not open the camera.';
      stopLiveScanner();
    }
  }

  function syncQrCountdown(isSharing, expiresAt) {
    clearInterval(qrCountdownInterval);
    if (!isSharing || !expiresAt) return;

    function updateCountdown() {
      qrSecondsLeft = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      if (!qrSecondsLeft) startSharing();
    }

    updateCountdown();
    if (qrSecondsLeft > 0) qrCountdownInterval = setInterval(updateCountdown, 1000);
  }

  onDestroy(() => {
    removeListener?.();
    close();
  });
</script>

<Dialog.Root open={opened} onOpenChange={(value) => { if (!value) close(); }}>
  <Dialog.Content class="qr-sheet gap-4 sm:max-w-sm">
    <div role="presentation" class="text-center touch-none"
      ontouchstart={(event) => touchStart = event.touches[0].clientY}
      ontouchend={(event) => {
        if (window.innerWidth < 768 && event.changedTouches[0].clientY - touchStart > 70) close();
      }}>
      <div class="mx-auto mb-4 h-1 w-10 rounded-full bg-white/25 md:hidden"></div>
      <Dialog.Title class="px-6 text-xl font-semibold">
        {#if mode === 'scan'}Scan QR
        {:else if mode === 'connecting'}Connecting…
        {:else if mode === 'error'}Couldn’t connect
        {:else}My QR{/if}
      </Dialog.Title>
      <Dialog.Description class="mt-1 text-sm text-ink-300">
        {#if mode === 'scan'}Point your camera at an Evenai QR code.
        {:else if mode === 'connecting'}Checking the QR code…
        {:else if mode !== 'share'}{result}
        {:else}Scan QR to connect and chat instantly.{/if}
      </Dialog.Description>
    </div>

    {#if mode === 'share'}
      <div class="grid justify-items-center gap-3 text-center">
        {#if qrError}
          <p role="alert">{qrError}</p>
          <Button variant="outline" onclick={startSharing}>Try again</Button>
        {:else if qrDataUrl && qrSecondsLeft > 0}
          <img class="qr-code" src={qrDataUrl} alt="Temporary connection QR code" />
          <p role="timer" class="rounded-full bg-primary/10 px-3 py-1.5 text-sm text-ink-200">
            QR code expires in <span class="font-semibold tabular-nums text-primary">{qrCountdown}</span>
          </p>
        {:else}
          <div class="grid h-64 place-items-center" role="status" aria-label="Creating QR code">
            <LoaderCircle class="animate-spin text-primary" />
          </div>
        {/if}
      </div>
      <Button class="w-full h-11 gap-2" onclick={startLiveScanner}>
        <ScanLine /> Scan QR
      </Button>
    {:else if mode === 'scan'}
      {#if liveScannerOpen}
        <div class:verifying={liveScanStatus === 'verifying'} class="scan-preview">
          {#if liveScannerStarting}
            <LoaderCircle size={28} class="absolute animate-spin text-primary" />
          {:else}
            <div class="scan-corners"></div><div class="scan-line"></div>
            {#if liveScanStatus === 'verifying'}
              <div class="scan-confirmation"><span class="scan-check">✓</span>QR detected</div>
            {/if}
          {/if}
          <video bind:this={liveScannerVideo} class:invisible={liveScannerStarting} autoplay playsinline muted></video>
        </div>
      {/if}
      {#if liveScannerError}<p role="alert" class="text-center text-amber-100">{liveScannerError}</p>{/if}
      {#if !liveScannerOpen}
        <Button disabled={scanningQr} onclick={startLiveScanner}>Restart camera</Button>
      {/if}
      <input bind:this={nativeQrInput} hidden type="file" accept="image/*" capture="environment" onchange={scanNativeQrImage} />
      <Button variant="outline" disabled={scanningQr} onclick={useNativeQrCamera}>
        <Camera /> {scanningQr ? 'Scanning…' : 'Capture photo instead'}
      </Button>
      <Button variant="ghost" onclick={showCode}><QrCode /> My QR</Button>
    {:else if mode === 'connecting'}
      <LoaderCircle class="mx-auto animate-spin text-primary" />
    {:else}
      <Button onclick={startLiveScanner}>Scan again</Button>
      <Button variant="ghost" onclick={showCode}><QrCode /> My QR</Button>
    {/if}
  </Dialog.Content>
</Dialog.Root>

<style>
  @media (max-width: 767px) {
    :global([data-slot=dialog-content].qr-sheet) {
      inset: auto 0 0;
      translate: none;
      max-width: 100%;
      max-height: 94dvh;
      border-radius: 1.5rem 1.5rem 0 0;
      padding: 1rem 1.25rem calc(1rem + env(safe-area-inset-bottom));
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .scan-check { animation: pop .24s ease-out; }
    @media (max-width: 767px) {
      :global(.qr-sheet[data-state=open]) { animation: rise .2s ease-out; }
    }
  }
  @keyframes pop { from { transform: scale(.65); opacity: 0; } }
  @keyframes rise { from { transform: translateY(100%); } }
  .scan-preview { display: grid; aspect-ratio: 1; place-items: center; overflow: hidden; border: 1px solid rgba(103,232,249,.28); border-radius: 1rem; background: #05070c; }
  .scan-preview video { width: 100%; height: 100%; object-fit: cover; }
  .scan-preview { position: relative; }
  .scan-corners { position: absolute; z-index: 1; width: 68%; aspect-ratio: 1; border: 2px solid rgba(103,232,249,.85); border-radius: 1rem; box-shadow: 0 0 0 999px rgba(0,0,0,.12); pointer-events: none; }
  .scan-line { position: absolute; z-index: 2; left: 16%; right: 16%; top: 18%; height: 2px; background: #67e8f9; box-shadow: 0 0 14px #67e8f9; animation: scan-line 1.8s ease-in-out infinite; pointer-events: none; }
  .scan-preview.verifying .scan-line { animation: none; top: 50%; background: #86efac; box-shadow: 0 0 18px #86efac; }
  .scan-confirmation { position: absolute; z-index: 3; display: flex; flex-direction: column; align-items: center; gap: .5rem; color: #dcfce7; font-size: .875rem; font-weight: 700; text-shadow: 0 1px 8px #000; }
  .scan-check { display: grid; width: 3rem; height: 3rem; place-items: center; border-radius: 999px; background: rgba(74, 222, 128, .92); color: #052e16; font-size: 1.5rem; box-shadow: 0 0 24px rgba(74, 222, 128, .8); }
  @keyframes scan-line { 0%, 100% { transform: translateY(0); opacity: .7; } 50% { transform: translateY(16rem); opacity: 1; } }
  .qr-code { width: 256px; height: auto; aspect-ratio: 1; max-width: 100%; border-radius: 12px; background: white; }

</style>
