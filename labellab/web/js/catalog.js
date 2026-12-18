// Static catalog data: printers, paper rolls, curated clipart.
window.CATALOG = (() => {
  const PRINTERS = [
    { id: "m02", name: "Phomemo M02", dots: 384, dpmm: 8, note: "203 dpi · 48 mm print width" },
    { id: "m02s", name: "M02S / M02 Pro", dots: 576, dpmm: 12, note: "300 dpi · 48 mm print width" },
  ];

  // Phomemo's 53 mm roll lineup for the M02 family (continuous rolls; you choose the length).
  // bg = what the preview looks like, ink = thermal print colour, fx = special preview effect.
  const PAPERS = [
    { id: "white-sticker", name: "White Sticker", bg: "#ffffff", ink: "#16161a", tag: "Sticker" },
    { id: "white-paper", name: "Plain Paper", bg: "#fbfaf6", ink: "#1d1d22", tag: "Non-adhesive" },
    { id: "clear", name: "Transparent", bg: "transparent", ink: "#111", fx: "clear", tag: "Sticker" },
    { id: "frosted", name: "Semi-Transparent", bg: "rgba(235,240,245,.72)", ink: "#111", fx: "frost", tag: "Sticker" },
    { id: "gold", name: "Gold Sparkle", bg: "#e8c46b", ink: "#2b1d05", fx: "sparkle", tag: "Glitter" },
    { id: "silver", name: "Silver Sparkle", bg: "#cdd2da", ink: "#15171c", fx: "sparkle", tag: "Glitter" },
    { id: "pink", name: "Pink", bg: "#f8c8d6", ink: "#1b1016", tag: "Pastel" },
    { id: "blue", name: "Blue", bg: "#bfdff6", ink: "#0d1620", tag: "Pastel" },
    { id: "purple", name: "Lavender", bg: "#d9c9f3", ink: "#150f20", tag: "Pastel" },
    { id: "yellow", name: "Yellow", bg: "#fbeb9c", ink: "#1d1a08", tag: "Pastel" },
    { id: "green", name: "Mint", bg: "#c5ecd0", ink: "#0d1a12", tag: "Pastel" },
    { id: "orange", name: "Orange", bg: "#fdcfa3", ink: "#21140a", tag: "Pastel" },
  ];

  // Curated household clipart (Tabler icon names). Verified by tools/fetch_assets.mjs.
  const ICON_SETS = {
    "Storage": ["box", "package", "archive", "packages", "folder", "file", "files", "paperclip", "tag", "tags", "bookmark", "label", "stack-2", "inbox", "basket", "shopping-bag", "luggage", "briefcase", "lock", "key"],
    "Kitchen": ["tools-kitchen-2", "chef-hat", "cup", "coffee", "bottle", "glass-full", "salt", "egg", "cookie", "bread", "apple", "carrot", "fish", "meat", "cheese", "milk", "pizza", "candy", "ice-cream", "soup", "bowl", "fridge", "microwave", "lemon", "cherry", "baguette", "pepper", "mushroom", "grill", "flame"],
    "Home": ["home", "sofa", "bed", "bath", "lamp", "bulb", "armchair", "door", "window", "toilet-paper", "wash-machine", "shirt", "hanger", "shoe", "umbrella", "spray", "bucket", "trash", "recycle", "first-aid-kit", "pill", "vaccine-bottle", "needle-thread", "scissors", "paw", "dog", "cat", "baby-carriage", "plant", "plant-2", "flower", "leaf", "seeding"],
    "Garage": ["tool", "tools", "hammer", "ruler-measure", "ruler-2", "paint", "brush", "bolt", "plug", "battery-4", "car", "bike", "ladder", "axe", "shovel", "bucket-droplet", "barrel", "wheel", "engine", "gas-station", "campfire", "tent", "fish-hook", "camper"],
    "Tech": ["device-laptop", "device-mobile", "device-tablet", "device-desktop", "headphones", "keyboard", "mouse", "usb", "plug-connected", "router", "wifi", "printer", "camera", "device-gamepad-2", "device-tv", "battery-charging", "cpu", "device-sd-card", "cloud", "qrcode"],
    "Kids & Fun": ["horse-toy", "lego", "puzzle", "ball-football", "ball-basketball", "ball-baseball", "ball-tennis", "robot", "dice-5", "cards", "palette", "pencil", "backpack", "school", "book", "books", "music", "guitar-pick", "rocket", "planet", "ufo", "mood-happy", "mood-kid", "train", "plane", "sailboat", "cube"],
    "Holidays": ["christmas-tree", "gift", "confetti", "cake", "balloon", "pumpkin-scary", "ghost", "egg-cracked", "heart", "star", "snowflake", "snowman", "confetti", "flag", "candle", "sparkles", "bell", "clover", "sun", "beach", "umbrella-2", "mask", "crown", "diamond"],
    "Signs": ["arrow-up", "arrow-down", "arrow-left", "arrow-right", "arrow-big-up-lines", "alert-triangle", "glass-full", "droplet", "snowflake", "flame", "check", "x", "circle-check", "circle-x", "info-circle", "exclamation-circle", "hand-stop", "lock", "eye", "biohazard", "radioactive", "bolt", "skull", "no-copyright", "thumb-up", "calendar", "clock", "map-pin", "phone", "mail"],
  }; /* end ICON_SETS */

  const LENGTHS = [30, 40, 50, 60, 70, 80, 100, 120, 150];

  return { PRINTERS, PAPERS, ICON_SETS, LENGTHS };
})();
