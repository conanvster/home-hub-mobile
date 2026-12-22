// Назви тек бази знань (як на сайті, сторінка «Знання»).
export const FOLDER_NAMES = {
  "": "Загальне",
  projects: "Проєкти",
  ideas: "Ідеї",
  dev: "Розробка",
  "house-and-garden": "Дім і сад",
  car: "Авто",
  "claude-rules": "Правила Claude",
  inbox: "Вхідні (ще не розкладено)",
  rezume: "Резюме",
  private: "Приватне",
  learning: "Навчання",
};
export const folderName = (f) =>
  FOLDER_NAMES[f] || String(f).split("/").map((p) => FOLDER_NAMES[p] || p).join(" / ");
export const folderOf = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
