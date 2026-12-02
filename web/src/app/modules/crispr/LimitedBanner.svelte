<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The statement of what this module does not do; it stands above every CRISPR result.
  import { LIMITED_TEXT } from "./crisprFormat";
</script>

<p class="banner" data-testid="limited-banner">{LIMITED_TEXT}</p>

<style>
  .banner { margin: 0 0 14px; padding: 8px 12px; border: 1px solid var(--line); border-left: 4px solid var(--yellow); border-radius: 6px; background: var(--panel2); color: var(--text); max-width: 60rem; }
</style>
