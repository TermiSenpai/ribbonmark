import { SelectField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { queries } from "../api.ts";
import { libraryName } from "../connectors/admin.ts";

/** Where a new work goes. With one library there is nothing to choose, so it is not seen. */
export function LibraryField({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (libraryId: string) => void;
}) {
  const { t } = useTranslation();
  const { data: libraries = [] } = useQuery(queries.libraries);
  if (libraries.length < 2) return null;
  return (
    <SelectField
      label={t("libraries.choose")}
      value={value ?? libraries[0]!.id}
      options={libraries.map((library) => ({ value: library.id, label: libraryName(library, t) }))}
      onChange={onChange}
    />
  );
}
