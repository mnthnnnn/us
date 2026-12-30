import { LettersScreen } from "@/features/letters/LettersScreen";
import { AppBack, PaperPage } from "@/features/shared";

/** Letters & Capsules live inside Us and are surfaced from Home cards (Master Plan §05 p. 11-12). */
export default function LettersIndexRoute() {
  return (
    <PaperPage>
      <AppBack label="Us" />
      <LettersScreen embedded />
    </PaperPage>
  );
}
