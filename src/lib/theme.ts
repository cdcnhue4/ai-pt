// Theme choice lives in localStorage and on <html data-theme>. Until the user picks
// one there's no attribute, so globals.css follows prefers-color-scheme. Shared by the
// root layout (server) and ThemeToggle (client), so it must not be a client module.

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "theme";

/** Runs in <head> before first paint so a stored theme never flashes. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
