<script>
  import {
    Sparkles,
    MessageCircle,
    HelpCircle,
    Handshake,
    LoaderCircle,
    RefreshCw,
    X,
  } from "@lucide/svelte";
  import { aiMeetingPrepStore } from "$lib/stores/eventStore";
  import { aiCreditsStore } from "$lib/stores/ai-credits";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import AmdAiLoading from "$lib/components/amd-ai-loading.svelte";
  import { toast } from "$lib/components/ui/sonner/index.js";


  export let open = false;
  export let connection = null;

  let generating = false;
  let generationError = "";

  // Reactive access to the store using the connection.id
  $: prepData = connection?.id ? $aiMeetingPrepStore[connection.id] : null;

  async function generatePrep(regenerate = false) {
    if (!connection?.id || generating) return;

    const connectionId = connection.id;
    generating = true;
    generationError = "";

    try {
      const url = `/api/meeting-prep?connection_id=${connectionId}${regenerate ? "&regenerate=true" : ""}`;
      const res = await fetch(url);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 429) {
          if (errData.error === "MONTHLY_AI_LIMIT_EXCEEDED") {
            aiCreditsStore.showExhaustedModal();
            return;
          }
          throw new Error(errData.message || "AI request limit reached");
        }
        throw new Error(errData.message || errData.error || "Failed to generate Meeting Prep");
      }

      const data = await res.json();

      // Update store
      aiMeetingPrepStore.update((store) => {
        return {
          ...store,
          [connectionId]: data,
        };
      });

      aiCreditsStore.useCredit();
      toast.success(
        regenerate
          ? "Meeting Prep regenerated"
          : "Meeting Prep generated successfully",
      );
    } catch (err) {
      generationError = err.message || "An unexpected error occurred";
      toast.error("Generation Failed", { description: generationError });
    } finally {
      generating = false;
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    class="sm:max-w-2xl bg-card border border-white/10 text-white p-0 max-h-[85vh] flex flex-col overflow-hidden"
  >
    <Dialog.Header
      class="border-b border-white/8 bg-card py-5 pl-5 pr-14 shrink-0 text-left wrap-anywhere"
    >
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div
            class="size-10 shrink-0 rounded-full bg-amber-400/10 border border-amber-400/20 flex items-center justify-center"
          >
            <Sparkles size={20} class="text-amber-300" />
          </div>
          <div>
            <Dialog.Title
              class="text-xl font-bold text-white flex items-center gap-2"
            >
              AI Meeting Prep
            </Dialog.Title>
            <Dialog.Description class="mt-0.5 text-sm text-ink-300">
              Prepare for your meeting with {connection?.profile
                ?.display_name || "your connection"} at {connection.event_name}
            </Dialog.Description>
          </div>
        </div>
      </div>
    </Dialog.Header>

    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
      {#if generating}
        <div class="flex flex-col items-center justify-center py-12">
          <AmdAiLoading
            message="Generating your AI Meeting Prep..."
            detail="Creating personalized conversation starters and analyzing collaboration opportunities."
          />
        </div>
      {:else if prepData}
        <div class="space-y-6">
          <!-- Conversation Starters -->
          <div class="space-y-3">
            <div class="flex items-center gap-2 mb-4">
              <MessageCircle size={18} class="text-cyan-400" />
              <h3 class="text-lg font-bold text-white">
                Conversation Starters
              </h3>
            </div>
            <ul class="space-y-3">
              {#each prepData.conversation_starters as starter}
                <li
                  class="flex items-start gap-3 leading-6"
                >
                  <span class="text-cyan-400 mt-0.5">•</span>
                  <span class="text-sm text-ink-200 leading-relaxed"
                    >{starter}</span
                  >
                </li>
              {/each}
            </ul>
          </div>

          <!-- Questions to Ask -->
          <div class="space-y-3">
            <div class="flex items-center gap-2 mb-4">
              <HelpCircle size={18} class="text-purple-400" />
              <h3 class="text-lg font-bold text-white">Questions to Ask</h3>
            </div>
            <ul class="space-y-3">
              {#each prepData.questions_to_ask as question}
                <li
                  class="flex items-start gap-3 leading-6"
                >
                  <span class="text-purple-400 mt-0.5">?</span>
                  <span class="text-sm text-ink-200 leading-relaxed"
                    >{question}</span
                  >
                </li>
              {/each}
            </ul>
          </div>

          <!-- Collaboration Opportunity -->
          <div
            class="glass rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5"
          >
            <div class="flex items-center gap-2 mb-3">
              <Handshake size={18} class="text-amber-400" />
              <h3 class="text-lg font-bold text-white">
                Collaboration Opportunity
              </h3>
            </div>
            <p class="text-sm leading-relaxed text-ink-200">
              {prepData.collaboration_opportunity}
            </p>
          </div>
        </div>
      {:else}
        <!-- Empty State -->
        <div
          class="flex flex-col items-center justify-center py-5 text-center"
        >
          <h3 class="text-xl font-bold text-white mb-2">Start the conversation</h3>
          <p class="text-sm text-ink-300 max-w-md mx-auto mb-8 leading-relaxed">
            Use both profiles and your match to prepare questions and ideas for working together.
          </p>
          <div
            class="flex flex-col items-center gap-2 relative group w-full mx-auto"
          >
            <Button
              class="w-full max-w-xs gap-2 px-3"
              onclick={() => generatePrep(false)}
            >
              <Sparkles size={18} />
              Generate meeting prep
            </Button>
            <p class="text-xs text-ink-400">Uses 1 AI credit</p>
          </div>
          {#if generationError}
            <p role="alert" class="mt-4 text-sm text-red-300">{generationError}</p>
          {/if}
        </div>
      {/if}
    </div>

    <!-- Footer for regeneration (only show if we have data) -->
    {#if prepData && !generating}
      <div
        class="border-t border-white/8 px-6 py-4 bg-black/20 shrink-0 flex flex-wrap gap-2 items-center justify-between"

      >
        <span class="text-xs text-ink-400"
          >Uses 1 AI credit</span
        >
        <Button
          variant="outline"
          class="gap-2 border-white/10 text-white hover:bg-white/10"
          onclick={() => generatePrep(true)}
        >
          <RefreshCw size={15} />
          Regenerate
        </Button>
      </div>
    {/if}
  </Dialog.Content>
</Dialog.Root>
