import { ErrorPages } from "../features/error-pages/error-pages";
import { SectionPageFrame } from "../shared/components/section-page-frame";
import { SECTION_PAGES } from "./section-pages/section-page-definitions";
import { SectionPageContent } from "./section-page-content";

export function SectionPage({ path }: { path: string }) {
  const definition = SECTION_PAGES[path];
  const page = definition?.meta;
  if (!page) return <ErrorPages status="404" />;
  const Hero = definition.hero;
  const StateProvider = definition.stateProvider;
  const frame = (
    <SectionPageFrame
      page={page}
      currentPath={path}
      showHero={definition.showSharedHero ?? true}
      hero={Hero ? <Hero /> : undefined}
    >
      <SectionPageContent path={path} />
    </SectionPageFrame>
  );
  return StateProvider ? <StateProvider>{frame}</StateProvider> : frame;
}
