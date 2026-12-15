import { bankLabel, useBankLocale } from "../i18n";
import { Button, DropdownMenu, type DataTableRowData, type UseDataTableReturn } from "@medusajs/ui";

type FilterMenuInstance = Pick<UseDataTableReturn<DataTableRowData>, "getFiltering" | "getFilters" | "addFilter" | "showSkeleton">;
/** UI4's FilterMenu does not expose a text trigger. Keep its radio editor and
 * filter bar, with the same native Medusa primitives and visible Add filter. */
export function TableFilterMenu({ instance }: { instance: FilterMenuInstance }) {
  useBankLocale();
  const active = Object.keys(instance.getFiltering());
  const available = instance.getFilters().filter(filter => !active.includes(filter.id));
  return <DropdownMenu>
    <DropdownMenu.Trigger asChild disabled={instance.showSkeleton || available.length === 0}>
      <Button size="small" variant="secondary" aria-busy={instance.showSkeleton || undefined}>{bankLabel("Add filter")}</Button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Content side="bottom" align="start">
      {available.map(filter => <DropdownMenu.Item key={filter.id} onClick={event => {
        event.stopPropagation();
        instance.addFilter({ id: filter.id, value: null });
      }}>{filter.label}</DropdownMenu.Item>)}
    </DropdownMenu.Content>
  </DropdownMenu>;
}
