// Food icons shown on menu cards and category tabs. Display only; nothing is stored.
// Emoji are drawn by the device itself, so no images are downloaded.

const CATEGORY_ART: Record<string, string> = {
  starters: "🥟",
  mains: "🍛",
  breads: "🫓",
  rice: "🍚",
  beverages: "🥤",
  desserts: "🍨",
};

const ITEM_ART: Record<string, string> = {
  "Paneer Tikka": "🍢",
  "Veg Samosa (2 pcs)": "🥟",
  "Hara Bhara Kebab": "🧆",
  "Chicken 65": "🍗",
  "Paneer Butter Masala": "🍛",
  "Dal Makhani": "🥘",
  "Butter Chicken": "🍛",
  "Mutton Rogan Josh": "🍲",
  "Tandoori Roti": "🫓",
  "Butter Naan": "🫓",
  "Garlic Naan": "🧄",
  "Laccha Paratha": "🥞",
  "Jeera Rice": "🍚",
  "Veg Dum Biryani": "🥘",
  "Chicken Dum Biryani": "🍗",
  "Masala Chai": "☕",
  "Sweet Lassi": "🥛",
  "Fresh Lime Soda": "🍋",
  "Gulab Jamun (2 pcs)": "🍡",
  Rasmalai: "🍮",
  "Kulfi Falooda": "🍨",
};

export const categoryArt = (categoryId: string) => CATEGORY_ART[categoryId] ?? "🍽️";
export const itemArt = (name: string, categoryId: string) => ITEM_ART[name] ?? categoryArt(categoryId);
