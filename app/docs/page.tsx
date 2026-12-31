import type { Metadata } from "next";
import DocsPage from "@/components/Docs";

export const metadata: Metadata = {
  title: "AayaKya API documentation — developer guide",
  description:
    "Integrate AayaKya live delivery tracking with your website or app: create deliveries by API, get customer and rider links, receive signed webhooks.",
};

export default function Page() {
  return <DocsPage />;
}
