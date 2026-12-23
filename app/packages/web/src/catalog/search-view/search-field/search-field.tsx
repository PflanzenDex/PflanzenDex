import { zodResolver } from "@hookform/resolvers/zod";
import type { Ref } from "react";
import { mergeRefs } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormRoot,
  useFieldForm,
} from "@/shared/ui/form";
import { SearchInput } from "@/shared/ui/search-input";
import { useShortcuts } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import { searchSchema, type SearchFields } from "../../shared/schemas";
import table from "../search-view.de.json";

const t = texts(table);

/**
 * The search field of the catalog. Its text is the text of the page, so a recent search that the keeper picks under the
 * field stands in it (US-ENT-13).
 */
export function SearchField(props: {
  searchText: string;
  onSearch: (text: string) => void;
  inputRef: Ref<HTMLInputElement>;
}) {
  const form = useFieldForm<SearchFields>({
    resolver: zodResolver(searchSchema),
    defaultValues: { search: props.searchText },
    values: { search: props.searchText },
  });
  const { hint } = useShortcuts();
  return (
    <Form {...form}>
      {/* A 10 rem basis keeps the field from shrinking to a sliver; at a larger text size the row wraps (issue 1019). */}
      <FormRoot role="search" className="min-w-0 grow basis-40">
        <FormField
          control={form.control}
          name="search"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="sr-only">{t("search.label")}</FormLabel>
              <FormControl>
                <SearchInput
                  {...field}
                  ref={mergeRefs(field.ref, props.inputRef)}
                  autoComplete="off"
                  maxLength={120}
                  placeholder={t("search.placeholder")}
                  keyHint={hint("search")}
                  onChange={(e) => {
                    field.onChange(e);
                    props.onSearch(e.target.value);
                  }}
                  onClear={() => {
                    field.onChange("");
                    props.onSearch("");
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </FormRoot>
    </Form>
  );
}
