<script>
  import { Check, CircleAlert, LoaderCircle } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { takeOAuthReturnPath } from "$lib/supabase/client";

  export let data;

  /** 'loading' | 'success' | 'error' */
  let phase = "loading";
  const errorMessage = "The sign-in link has expired or is invalid. Please try again.";

  onMount(() => {
    if (data.exchangeOk) {
      phase = "success";
      window.location.replace(takeOAuthReturnPath(data.next));
      return;
    }
    phase = "error";
    const timer = setTimeout(() => window.location.replace("/"), 2500);
    return () => clearTimeout(timer);
  });
</script>

<svelte:head>
  <title>Authenticating… | Evenai</title>
</svelte:head>

<main class="grid min-h-dvh place-items-center p-5">
  <section class="workspace-panel w-full max-w-sm space-y-3 p-8 text-center" aria-live="polite" aria-busy={phase === "loading"}>
    {#if phase === "loading"}
      <LoaderCircle size={32} class="mx-auto animate-spin text-primary" />
      <h1 class="text-xl font-semibold">Signing in to Evenai…</h1>
    {:else if phase === "success"}
      <Check size={32} class="mx-auto text-emerald-300" />
      <h1 class="text-xl font-semibold">Signed in</h1>
      <p class="text-sm text-ink-300">Opening Evenai…</p>
    {:else}
      <CircleAlert size={32} class="mx-auto text-primary" />
      <h1 class="text-xl font-semibold">Couldn’t sign in</h1>
      <p class="text-sm leading-6 text-ink-300">{errorMessage}</p>
      <a class="inline-block py-2 font-medium text-primary hover:underline" href="/">Return to Evenai</a>
    {/if}
  </section>
</main>
