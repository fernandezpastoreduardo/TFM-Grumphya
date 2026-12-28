import { LessonDialog } from "../../../shared/components/lesson-dialog";

export function PricingLessonDialog({ onClose }: { onClose: () => void }) {
  return (
    <LessonDialog
      eyebrow="Una lección gratis"
      title="¿Aún estamos así de verde?"
      mascotSrc="/assets/grumphya/ultrachachi-reality-check.svg"
      onClose={onClose}
    >
      <p>
        La IA es cara. NADIE te ofrecerá algo potenciado por IA sin cobrarte más
        al mes o por cada uso.
      </p>
      <p>Si lo hacen, será porque venderán tus datos, y aquí no hacemos eso.</p>
      <strong>Tus buenas ideas, las aprobadas, son tuyas y solo tuyas.</strong>
    </LessonDialog>
  );
}
