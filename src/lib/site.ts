/** Shared site constants + navigation helper. */

export const DISCORD_URL = "https://discord.gg/ZpuHG457RB";

/** Smooth-scroll to a section by id. */
export function scrollToId(id: string) {
  if (id === "hero") {
    // The hero is a tall pinned scene: its start is the top of the page.
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}
