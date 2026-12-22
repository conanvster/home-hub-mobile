// Спільні дизайн-токени: кольори темної теми, відступи, радіуси, мінімальна зона натиску.
// Нові екрани беруть значення звідси, щоб картки, кнопки й заголовки були однакові всюди.
export const colors = {
  bg: "#111827",          // фон екрана
  surface: "#1f2937",     // картки, поля
  surfaceAlt: "#374151",  // неактивні чіпи, натиснуті стани
  border: "#374151",
  text: "#f9fafb",
  textMuted: "#9ca3af",   // підписи (контраст ≥ 4.5:1 на bg)
  textFaint: "#6b7280",   // лише другорядні дрібниці
  primary: "#3b82f6",
  primaryStrong: "#1d4ed8",
  success: "#22c55e",
  warning: "#f59e0b",
  danger: "#f87171",
  dangerBorder: "#7f1d1d",
  dangerBg: "#2d1515",
  ai: "#7e22ce",
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

// Мінімальна висота кнопки/рядка (Material: 48dp, Apple: 44pt)
export const TOUCH = 44;
