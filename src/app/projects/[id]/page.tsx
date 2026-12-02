import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ProjectWorkspace } from "@/components/assets/project-workspace";
import {
  getProjectById,
  listBackgroundsByProject,
  listCharactersByProject,
  listElementsByProject,
  listIllustrationsByProject,
  listMangaPagesByProject,
} from "@/lib/db";
import { getDb } from "@/lib/db/server";

async function ProjectWorkspaceLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const db = getDb();

  const project = getProjectById(db, id);
  if (!project) {
    notFound();
  }

  const backgrounds = listBackgroundsByProject(db, id);
  const elements = listElementsByProject(db, id);
  const characters = listCharactersByProject(db, id);
  const illustrations = listIllustrationsByProject(db, id);
  const mangaPages = listMangaPagesByProject(db, id);

  return (
    <ProjectWorkspace
      initialProject={project}
      initialBackgrounds={backgrounds}
      initialElements={elements}
      initialCharacters={characters}
      initialIllustrations={illustrations}
      initialMangaPages={mangaPages}
    />
  );
}

export default function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-50 px-4 py-12 text-center text-sm text-zinc-500 dark:bg-black">
          프로젝트 에셋을 불러오는 중...
        </div>
      }
    >
      <ProjectWorkspaceLoader params={params} />
    </Suspense>
  );
}
