import type { Annotation, AnnotationInput, WorkDetail } from "@app/api-contract";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { noteStore, now, queries, queryClient } from "../api.ts";
import { newId } from "./notes.ts";

const { queryKey } = queries.annotations;

/** Every note, with the changes made here already in place. */
export function useNotes() {
  const { data, error, refetch } = useQuery(queries.annotations);
  const [unsent, setUnsent] = useState(false);
  // The changes that wait on the device are applied each time the list changes, here or on the server.
  const list = useMemo(() => noteStore.merge(data ?? []), [data]);

  const apply = useCallback(
    async (change: (notes: Annotation[]) => Annotation[], send: () => Promise<boolean>) => {
      await queryClient.cancelQueries({ queryKey });
      const sent = send();
      queryClient.setQueryData<Annotation[]>(queryKey, (notes) => change(notes ?? []));
      const isSent = await sent;
      setUnsent(!isSent);
      if (isSent) await queryClient.invalidateQueries({ queryKey });
    },
    [],
  );

  const save = useCallback(
    (note: Annotation, options?: { keepalive?: boolean }) => {
      const next = { ...note, updatedAt: now().toISOString() };
      const isSame = ({ id }: Annotation) => id === note.id;
      void apply(
        (notes) =>
          notes.some(isSame) ? notes.map((item) => (isSame(item) ? next : item)) : [...notes, next],
        () => noteStore.save(next, { ...options, over: note.updatedAt }),
      );
      return next;
    },
    [apply],
  );
  const remove = useCallback(
    (id: string) =>
      void apply(
        (notes) => notes.filter((note) => note.id !== id),
        () => noteStore.remove(id),
      ),
    [apply],
  );
  return {
    list,
    isLoaded: data !== undefined,
    error,
    refetch,
    save,
    remove,
    /** The last change could not reach the server. */
    unsent,
    dismissUnsent: useCallback(() => setUnsent(false), []),
  };
}
export type Notes = ReturnType<typeof useNotes>;

export function newNote(
  work: Pick<WorkDetail, "id" | "title">,
  chapter: { id: string; number: string; title: string | null },
  input: Pick<AnnotationInput, "kind" | "color" | "anchor">,
): Annotation {
  const createdAt = now().toISOString();
  return {
    ...input,
    id: newId(),
    note: "",
    createdAt,
    updatedAt: createdAt,
    located: true,
    workId: work.id,
    workTitle: work.title,
    chapterId: chapter.id,
    chapterNumber: chapter.number,
    chapterTitle: chapter.title,
    chapterAvailable: true,
  };
}
