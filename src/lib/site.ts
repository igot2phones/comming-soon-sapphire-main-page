import { flyTo, motion } from "./motion";

export const DISCORD_URL = "https://discord.gg/ZpuHG457RB";

/**
 * Fly to a part of the page. Sections line up with the top of the screen;
 * the signup panels are brought to the middle, form ready to type in.
 */
export function goTo(id: "top" | "about" | "newsletter" | "signup") {
  const el = id === "top" ? null : document.getElementById(id);
  if (!el) return flyTo(0);
  const r = el.getBoundingClientRect();
  if (id !== "signup") return flyTo(r.top + window.scrollY);
  const field = el.querySelector<HTMLInputElement>("input[type=email]");
  const panel = field?.closest(".panel")?.getBoundingClientRect() ?? r;
  const room = Math.max(72, (motion.vh - panel.height) / 2);
  flyTo(panel.top + window.scrollY - room, () => {
    // Don't pop up a phone keyboard uninvited.
    if (motion.fine) field?.focus({ preventScroll: true });
  });
}
