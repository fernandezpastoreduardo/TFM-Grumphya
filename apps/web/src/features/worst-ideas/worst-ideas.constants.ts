import type { RankingSource, RankingTabId } from "./worst-ideas.models";

export const WORST_IDEAS_ENDPOINT = "/api/worst-ideas";
export const WORST_IDEAS_ALL_TIME_ENDPOINT = "/api/worst-ideas/all-time";
export const ERROR_MESSAGE =
  "No se ha podido cargar el ranking. Prueba de nuevo.";
// Keep in sync with the public ranking endpoint's maximum response size.
export const MAX_RANKING_ITEMS = 10;
// Keep in sync with the pinned rules in worst-ideas.scss.
export const PINNED_RANKING_POSITIONS = 3;
export const EMPTY_WEEKLY_MESSAGE =
  "Esta semana no hay ideas en el ranking. Qué semana tan sospechosamente sensata.";
export const EMPTY_ALL_TIME_MESSAGE =
  "Aún no hay ideas rechazadas para inaugurar este ranking. No te emociones.";

export const WORST_IDEAS_PAGE_TITLE = "El muro de la vergüenza";
export const WORST_IDEAS_PAGE_INTRO =
  "Una pequeña clasificación de ocurrencias que se han ganado una pausa y una conversación seria.";
export const WORST_IDEAS_HERO_IMAGE_SRC =
  "/assets/grumphya/worst-ideas-wall.webp";
export const WORST_IDEAS_HERO_IMAGE_WIDTH = 600;
export const WORST_IDEAS_HERO_IMAGE_HEIGHT = 480;
export const WORST_IDEAS_HERO_IMAGE_ALT =
  "Grumphya, la criatura que examina las ideas";

export const RANKING_CARD_EYEBROW = "Ranking público";
export const RANKING_CARD_TITLE = "Ideas que necesitan sentarse";
export const RANKING_TABS_LABEL = "Periodo del ranking";
export const RANKING_FREE_SLOT_TEXT = "Hueco libre. Que no sea el tuyo.";
export const RANKING_PRIVACY_NOTE =
  "Solo mostramos títulos breves y cantidades. Sin autor. Sin texto original. Sin cotilleo identificable.";
export const RANKING_RETRY_LABEL = "Volver a intentarlo";
export const TIMES_SINGULAR = "vez";
export const TIMES_PLURAL = "veces";

export const RANKING_SOURCES: Record<RankingTabId, RankingSource> = {
  weekly: {
    endpoint: WORST_IDEAS_ENDPOINT,
    countField: "weeklyCount",
    tabLabel: "Esta semana",
    loadingLabel: "Cargando el ranking semanal",
    listLabel: "Ranking semanal de ideas rechazadas",
    emptyMessage: EMPTY_WEEKLY_MESSAGE,
  },
  allTime: {
    endpoint: WORST_IDEAS_ALL_TIME_ENDPOINT,
    countField: "count",
    tabLabel: "Desde el inicio",
    loadingLabel: "Cargando el ranking histórico",
    listLabel: "Ranking histórico de ideas rechazadas",
    emptyMessage: EMPTY_ALL_TIME_MESSAGE,
  },
};
