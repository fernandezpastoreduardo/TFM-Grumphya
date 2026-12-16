export const TYPING_LABEL = "Grumphya está escribiendo";
export const NO_PREVIOUS_ROASTS_TEXT = "No hay mensajes anteriores guardados.";
export const USER_AVATAR_TEXT = "TÚ";
export const GRUMPHYA_AVATAR_SRC = "/assets/grumphya/mascot-isotype.svg";
export const GRUMPHYA_AVATAR_SIZE = 27;

// Only the opening exchanges are fixtures; submitted messages use the roast endpoint.
export const SAMPLE_EXCHANGES = [
  {
    user: "Quiero una app que haga mi trabajo mientras duermo.",
    grumphya:
      "La idea ya existe: se llama contratar a alguien. Lo de pagarle suele ser la parte que sorprende.",
  },
  {
    user: "¿Y si juntamos todas las redes sociales en una?",
    grumphya:
      "Por fin: una forma de recibir todas las notificaciones que ya estabas ignorando.",
  },
  {
    user: "Mi idea vale mil millones.",
    grumphya:
      "Qué bien. Cuando encuentres a alguien dispuesto a pagar uno, me avisas.",
  },
] as const;
