import {
  createFolder,
  defaultTerminal,
  disableShortcuts,
  dockApps,
  remapKeys,
  showFolder,
  type Setting,
} from "../tools/Settings.ts";

/**
 * macOS preferences. Most are written with `defaults write`; the function calls
 * cover what it can't change.
 *
 * To find the domain and key behind a switch in System Settings, run
 * `mac find-setting` and flip it.
 */
export const SETTINGS: Setting[] = [
  // ── Keyboard and text ───────────────────────────────────────────────────
  remapKeys([{ from: "Caps Lock", to: "Escape" }]),
  // Raycast and CleanShot use these keys instead.
  disableShortcuts("the Spotlight shortcuts", [64, 65]),
  disableShortcuts("the screenshot shortcuts", [28, 29, 30, 31, 184]),
  {
    description: "Repeat a held key instead of showing accented characters",
    domain: "NSGlobalDomain",
    key: "ApplePressAndHoldEnabled",
    type: "bool",
    value: false,
  },
  {
    description: "Set a blazingly fast key repeat rate",
    domain: "NSGlobalDomain",
    key: "KeyRepeat",
    type: "int",
    value: 1,
  },
  {
    description: "Set a short delay before keys repeat",
    domain: "NSGlobalDomain",
    key: "InitialKeyRepeat",
    type: "int",
    value: 12,
  },
  {
    description: "Enable full keyboard access for all controls",
    domain: "NSGlobalDomain",
    key: "AppleKeyboardUIMode",
    type: "int",
    value: 3,
  },
  {
    description: "Disable smart quotes",
    domain: "NSGlobalDomain",
    key: "NSAutomaticQuoteSubstitutionEnabled",
    type: "bool",
    value: false,
  },
  {
    description: "Disable smart dashes",
    domain: "NSGlobalDomain",
    key: "NSAutomaticDashSubstitutionEnabled",
    type: "bool",
    value: false,
  },
  {
    description: "Disable autocorrect",
    domain: "NSGlobalDomain",
    key: "NSAutomaticSpellingCorrectionEnabled",
    type: "bool",
    value: false,
  },
  {
    description: "Disable inline text predictions",
    domain: "NSGlobalDomain",
    key: "NSAutomaticInlinePredictionEnabled",
    type: "bool",
    value: false,
  },

  // ── General ─────────────────────────────────────────────────────────────
  {
    description: "Disable natural scrolling",
    domain: "NSGlobalDomain",
    key: "com.apple.swipescrolldirection",
    type: "bool",
    value: false,
  },
  {
    description: "Save to disk by default, not iCloud",
    domain: "NSGlobalDomain",
    key: "NSDocumentSaveNewDocumentsToCloud",
    type: "bool",
    value: false,
  },
  {
    description: "Expand the save dialog by default",
    domain: "NSGlobalDomain",
    key: "NSNavPanelExpandedStateForSaveMode",
    type: "bool",
    value: true,
  },
  {
    description: "Expand the print dialog by default",
    domain: "NSGlobalDomain",
    key: "PMPrintingExpandedStateForPrint2",
    type: "bool",
    value: true,
  },
  {
    description: "Silence the system beep",
    domain: "NSGlobalDomain",
    key: "com.apple.sound.beep.volume",
    type: "float",
    value: 0,
  },
  {
    description: "Disable the Messages send sound",
    domain: "com.apple.iChat",
    key: "PlaySentSound",
    type: "bool",
    value: false,
  },
  {
    description: "Show the date in the menu bar only when there's room",
    domain: "com.apple.menuextra.clock",
    key: "ShowDate",
    type: "int",
    value: 0,
    restart: "ControlCenter",
  },

  // ── Finder ──────────────────────────────────────────────────────────────
  showFolder("~/Library"),
  {
    description: "Show hidden files",
    domain: "com.apple.finder",
    key: "AppleShowAllFiles",
    type: "bool",
    value: true,
    restart: "Finder",
  },
  {
    description: "Show all file extensions",
    domain: "NSGlobalDomain",
    key: "AppleShowAllExtensions",
    type: "bool",
    value: true,
    restart: "Finder",
  },
  {
    description: "Show the path bar",
    domain: "com.apple.finder",
    key: "ShowPathbar",
    type: "bool",
    value: true,
    restart: "Finder",
  },
  {
    description: "Show the status bar",
    domain: "com.apple.finder",
    key: "ShowStatusBar",
    type: "bool",
    value: true,
    restart: "Finder",
  },
  {
    description: "Use list view by default",
    domain: "com.apple.finder",
    key: "FXPreferredViewStyle",
    type: "string",
    value: "Nlsv",
    restart: "Finder",
  },
  {
    description: "Keep folders on top",
    domain: "com.apple.finder",
    key: "_FXSortFoldersFirst",
    type: "bool",
    value: true,
    restart: "Finder",
  },
  {
    description: "Don't create .DS_Store files on network volumes",
    domain: "com.apple.desktopservices",
    key: "DSDontWriteNetworkStores",
    type: "bool",
    value: true,
  },

  // ── Dock, windows, and Mission Control ──────────────────────────────────
  dockApps([
    "/System/Applications/Messages.app",
    "/Applications/Google Chrome.app",
    "/Applications/Obsidian.app",
    "/Applications/Ghostty.app",
    // Installed by hand; see the README.
    "~/Applications/Chrome Apps.localized/Google Tasks.app",
  ]),
  {
    description: "Set the Dock icon size",
    domain: "com.apple.dock",
    key: "tilesize",
    type: "float",
    value: 68,
    restart: "Dock",
  },
  {
    description: "Tile windows without margins",
    domain: "com.apple.WindowManager",
    key: "EnableTiledWindowMargins",
    type: "bool",
    value: false,
    restart: "WindowManager",
  },
  {
    description: "Hide the Dock automatically",
    domain: "com.apple.dock",
    key: "autohide",
    type: "bool",
    value: true,
    restart: "Dock",
  },
  {
    description: "Show the Dock without a delay",
    domain: "com.apple.dock",
    key: "autohide-delay",
    type: "float",
    value: 0,
    restart: "Dock",
  },
  {
    description: "Speed up the Dock animation",
    domain: "com.apple.dock",
    key: "autohide-time-modifier",
    type: "float",
    value: 0.2,
    restart: "Dock",
  },
  {
    description: "Speed up the Mission Control animation",
    domain: "com.apple.dock",
    key: "expose-animation-duration",
    type: "float",
    value: 0.1,
    restart: "Dock",
  },

  // ── Screenshots ─────────────────────────────────────────────────────────
  // macOS falls back to the Desktop if this folder doesn't exist.
  createFolder("~/Screenshots"),
  {
    description: "Save screenshots to ~/Screenshots",
    domain: "com.apple.screencapture",
    key: "location",
    type: "string",
    value: "~/Screenshots",
    restart: "SystemUIServer",
  },
  {
    description: "Disable the screenshot thumbnail preview",
    domain: "com.apple.screencapture",
    key: "show-thumbnail",
    type: "bool",
    value: false,
    restart: "SystemUIServer",
  },

  // ── Terminals ───────────────────────────────────────────────────────────────
  defaultTerminal({ name: "Ghostty", bundleId: "com.mitchellh.ghostty" }),
  // iTerm reads its own preferences from this folder, so they aren't in home/.
  {
    description: "Load iTerm preferences from this repo",
    domain: "com.googlecode.iterm2",
    key: "LoadPrefsFromCustomFolder",
    type: "bool",
    value: true,
  },
  {
    description: "Set the folder iTerm preferences are loaded from",
    domain: "com.googlecode.iterm2",
    key: "PrefsCustomFolder",
    type: "string",
    value: "~/Projects/mac-setup/config/iterm2",
  },
];
