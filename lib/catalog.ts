/** Interest categories, same list and order as the prototype (CATS). */
export const CATEGORIES = [
  "Classics", "Romance", "Horror", "Adventure", "History", "Philosophy", "Science", "Fantasy",
  "Business", "Self-help", "Poetry", "Biography", "Technology", "Psychology", "Finance", "Travel",
] as const;
export type Category = (typeof CATEGORIES)[number];
