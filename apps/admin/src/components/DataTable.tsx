import {
  columnVisibilityFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type ColumnVisibilityState,
  type RowData,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import { EmptyState, ErrorState, LoadingRows } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/cn';

export const tableKitFeatures = tableFeatures({ columnVisibilityFeature });
export type KitColumn<T extends RowData> = ColumnDef<typeof tableKitFeatures, T, any>;

export type DataTableProps<T extends RowData> = {
  testId: string;
  columns: KitColumn<T>[];
  data: T[] | undefined;
  getRowId: (row: T) => string;
  isLoading: boolean;
  isFetching?: boolean;
  error: unknown;
  onRetry: () => void;
  /** Server paging (cursor). */
  total: number | undefined;
  pageNumber: number;
  pageSize: number;
  hasNext: boolean;
  onNext: () => void;
  onPrev: () => void;
  /** Server sorting: column id → the API's sort key; `sort` is e.g. "-joined". */
  sortable?: Record<string, string>;
  sort?: string;
  onSort?: (sort: string) => void;
  /** Column picker (kept in the URL). */
  hiddenColumns: string[];
  onHiddenColumnsChange: (ids: string[]) => void;
  toolbar?: ReactNode;
  onExport?: () => void;
  exporting?: boolean;
  /** Filters are on: an empty page means "no match", not "nothing yet". */
  filtered: boolean;
  emptyTitle: string;
  emptyBody?: string;
  onClearFilters?: () => void;
  onRowClick?: (row: T) => void;
};

/**
 * The panel's table: server paging, sorting and filters (all in the URL), a column picker,
 * an audited CSV export, and the loading / empty / no-match / error / offline states.
 */
export function DataTable<T extends RowData>(props: DataTableProps<T>) {
  const { testId } = props;
  const columnVisibility = useMemo<ColumnVisibilityState>(
    () => Object.fromEntries(props.hiddenColumns.map((id) => [id, false])),
    [props.hiddenColumns],
  );
  const table = useTable({
    features: tableKitFeatures,
    columns: props.columns,
    data: props.data ?? EMPTY,
    getRowId: (row: T) => props.getRowId(row),
    state: { columnVisibility },
    onColumnVisibilityChange: (updater) => {
      const next = typeof updater === 'function' ? updater(columnVisibility) : updater;
      props.onHiddenColumnsChange(
        Object.entries(next)
          .filter(([, visible]) => !visible)
          .map(([id]) => id),
      );
    },
  });

  const first = props.total === undefined ? 0 : (props.pageNumber - 1) * props.pageSize + 1;
  const last = (props.pageNumber - 1) * props.pageSize + (props.data?.length ?? 0);

  let body: ReactNode;
  if (props.isLoading) body = <LoadingRows testId={`${testId}-loading`} />;
  else if (props.error && !props.data)
    body = <ErrorState error={props.error} onRetry={props.onRetry} testId={`${testId}-error`} />;
  else if (!props.data?.length)
    body = props.filtered ? (
      <EmptyState
        testId={`${testId}-no-match`}
        title="Nothing matches these filters"
        body="Try fewer filters or another search."
        action={
          props.onClearFilters ? (
            <Button variant="secondary" size="sm" onClick={props.onClearFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
      />
    ) : (
      <EmptyState testId={`${testId}-empty`} title={props.emptyTitle} body={props.emptyBody} />
    );

  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">{props.toolbar}</div>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" data-testid={`${testId}-columns`}>
                <Columns3 aria-hidden className="h-4 w-4" /> Columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Show columns</DropdownMenuLabel>
              {table
                .getAllLeafColumns()
                .filter((c) => c.getCanHide())
                .map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    onCheckedChange={(v) => column.toggleVisibility(!!v)}
                    onSelect={(e) => e.preventDefault()}
                    data-testid={`${testId}-column-${column.id}`}>
                    {typeof column.columnDef.header === 'string'
                      ? column.columnDef.header
                      : column.id}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {props.onExport ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={props.onExport}
              disabled={props.exporting || !props.data?.length}
              data-testid={`${testId}-export`}>
              <Download aria-hidden className="h-4 w-4" />
              {props.exporting ? 'Exporting…' : 'Export CSV'}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-surface-muted">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const sortKey = props.sortable?.[header.column.id];
                  const active = sortKey && props.sort?.replace(/^-/, '') === sortKey;
                  const desc = active && props.sort?.startsWith('-');
                  const label = header.isPlaceholder ? null : <table.FlexRender header={header} />;
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined}
                      className="whitespace-nowrap border-b border-border px-3 py-2 text-xs font-semibold text-text-muted">
                      {sortKey && props.onSort ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 hover:text-text"
                          onClick={() => props.onSort!(active && !desc ? `-${sortKey}` : sortKey)}
                          data-testid={`${testId}-sort-${header.column.id}`}>
                          {label}
                          {active ? (
                            desc ? (
                              <ArrowDown aria-hidden className="h-3 w-3" />
                            ) : (
                              <ArrowUp aria-hidden className="h-3 w-3" />
                            )
                          ) : null}
                        </button>
                      ) : (
                        label
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          {body ? null : (
            <tbody className={cn(props.isFetching && 'opacity-60')}>
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  data-testid={`${testId}-row-${row.id}`}
                  className={cn(
                    'border-b border-border last:border-b-0',
                    props.onRowClick && 'cursor-pointer hover:bg-surface-muted',
                  )}
                  onClick={props.onRowClick ? () => props.onRowClick!(row.original) : undefined}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-2 align-top text-text">
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          )}
        </table>
        {body}
      </div>

      <div className="flex items-center justify-between text-sm text-text-muted">
        <span data-testid={`${testId}-range`}>
          {props.total === undefined || !props.data?.length
            ? ' '
            : `${first}–${last} of ${props.total}`}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={props.onPrev}
            disabled={props.pageNumber <= 1}
            data-testid={`${testId}-prev`}>
            <ChevronLeft aria-hidden className="h-4 w-4" /> Previous
          </Button>
          <span>Page {props.pageNumber}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={props.onNext}
            disabled={!props.hasNext}
            data-testid={`${testId}-next`}>
            Next <ChevronRight aria-hidden className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

const EMPTY: never[] = [];
