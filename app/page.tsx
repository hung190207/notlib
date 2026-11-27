import Studio from "./studio";
import { LanguageProvider } from "./language";
export default function Page() {
  return (
    <LanguageProvider>
      <Studio />
    </LanguageProvider>
  );
}
