import { RoastHero } from "./components/RoastHero";
import { useRoastSwing } from "./roast-swing-context";

// Eager entry for the /descargate hero: it renders from the initial HTML and
// does not import the lazily loaded roast workspace.
export function RoastPageHero() {
  const { swingCount } = useRoastSwing();
  return <RoastHero swingCount={swingCount} />;
}
