import { notFound } from "next/navigation";

import { LEARN_STAGES, isStageSlug } from "../example";
import { HowItWorks } from "../HowItWorks";
import { loadLesson } from "../learn";
import "../how-it-works.css";

export const metadata = { title: "How it works · Ramble" };

export function generateStaticParams() {
  return LEARN_STAGES.map((s) => ({ stage: s.slug }));
}

export default async function Page({
  params,
}: PageProps<"/how-it-works/[stage]">) {
  const { stage } = await params;
  if (!isStageSlug(stage)) notFound();
  return <HowItWorks stage={stage} lesson={await loadLesson(stage)} />;
}
