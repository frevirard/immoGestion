import { Component, computed, input, signal } from '@angular/core';

type SortValue = string | number | boolean | null | undefined;
type SortDirection = 'ascending' | 'descending';
const PAGE_SIZES = [5, 10, 20, 50, 100];
const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

export class TableView<T> {
  private readonly sortOrder = signal<{ key: string; direction: SortDirection } | null>(null);
  private readonly requestedPage = signal(1);
  readonly pageSize = signal(5);
  readonly total = computed(() => this.source().length);
  readonly lastPage = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly page = computed(() => Math.min(this.requestedPage(), this.lastPage()));
  readonly visiblePages = computed(() => {
    const first = Math.max(1, Math.min(this.page() - 2, this.lastPage() - 4));
    return Array.from({ length: Math.min(5, this.lastPage()) }, (_, index) => first + index);
  });
  readonly rows = computed(() => {
    const sort = this.sortOrder();
    const source = this.source();
    const value = sort && this.columns[sort.key];
    const sorted = sort && value
      ? source.map((row) => ({ row, value: value(row) })).sort((a, b) => {
          if (a.value == null || a.value === '') return b.value == null || b.value === '' ? 0 : 1;
          if (b.value == null || b.value === '') return -1;
          const order = typeof a.value === 'number' && typeof b.value === 'number'
            ? a.value - b.value : collator.compare(String(a.value), String(b.value));
          return sort.direction === 'ascending' ? order : -order;
        }).map(({ row }) => row)
      : source;
    const start = (this.page() - 1) * this.pageSize();
    return sorted.slice(start, start + this.pageSize());
  });
  readonly sortKeys: string[];

  constructor(
    private readonly source: () => readonly T[],
    private readonly columns: Record<string, (row: T) => SortValue>,
  ) {
    this.sortKeys = Object.keys(columns);
  }

  sortDirection(key: string): SortDirection | null {
    const order = this.sortOrder();
    return order?.key === key ? order.direction : null;
  }

  sortBy(key: string): void {
    if (!this.sortKeys.includes(key)) return;
    const direction = this.sortDirection(key) === 'ascending' ? 'descending' : 'ascending';
    this.sortOrder.set({ key, direction });
    this.goTo(1);
  }

  setPageSize(size: number): void {
    if (!PAGE_SIZES.includes(size)) return;
    this.pageSize.set(size);
    this.goTo(1);
  }

  goTo(page: number): void {
    this.requestedPage.set(Math.max(1, Math.min(page, this.lastPage())));
  }
}

type TableControls = Pick<TableView<unknown>,
  'sortBy' | 'sortDirection' | 'sortKeys' | 'total' | 'pageSize' | 'page' |
  'lastPage' | 'visiblePages' | 'setPageSize' | 'goTo'
>;

@Component({
  selector: 'th[appTableSort]',
  host: { scope: 'col', '[attr.aria-sort]': 'table().sortDirection(sortKey())' },
  template: `
    <button class="table-sort-button" type="button" (click)="table().sortBy(sortKey())">
      {{ sortKey() }}
      <span aria-hidden="true">{{ table().sortDirection(sortKey()) === 'ascending' ? '↑' :
        table().sortDirection(sortKey()) === 'descending' ? '↓' : '↕' }}</span>
    </button>
  `,
})
export class TableSortHeaderComponent {
  readonly table = input.required<TableControls>({ alias: 'appTableSort' });
  readonly sortKey = input.required<string>();
}

@Component({
  selector: 'app-table-pagination',
  template: `
    <nav class="table-pagination" aria-label="Pagination">
      <label>
        Lignes par page
        <select [value]="table().pageSize()" (change)="changeSize($event)">
          @for (size of sizes; track size) {
            <option [value]="size">{{ size }}</option>
          }
        </select>
      </label>
      @if (sortKeys().length) {
        <label class="table-mobile-sort">
          Trier
          <select (change)="changeSort($event)">
            <option value="">Choisir une colonne</option>
            @for (key of sortKeys(); track key) {
              <option [value]="key">{{ key }}{{ table().sortDirection(key) === 'ascending' ? ' ↑' :
                table().sortDirection(key) === 'descending' ? ' ↓' : '' }}</option>
            }
          </select>
        </label>
      }
      <span aria-live="polite">{{ table().total() }} ligne(s) · Page {{ table().page() }}/{{ table().lastPage() }}</span>
      <div class="table-page-buttons">
        <button type="button" class="ghost-button" [disabled]="table().page() === 1"
          (click)="table().goTo(table().page() - 1)">Précédent</button>
        @if (table().lastPage() > 1) {
          @for (page of table().visiblePages(); track page) {
            <button type="button" class="ghost-button page-button" [class.active]="table().page() === page"
              [attr.aria-current]="table().page() === page ? 'page' : null" (click)="table().goTo(page)">
              {{ page }}
            </button>
          }
        }
        <button type="button" class="ghost-button" [disabled]="table().page() === table().lastPage()"
          (click)="table().goTo(table().page() + 1)">Suivant</button>
      </div>
    </nav>
  `,
})
export class TablePaginationComponent {
  readonly table = input.required<TableControls>();
  readonly hiddenSortKey = input('');
  protected readonly sortKeys = computed(() => this.table().sortKeys.filter((key) => key !== this.hiddenSortKey()));
  protected readonly sizes = PAGE_SIZES;

  changeSize(event: Event): void {
    this.table().setPageSize(Number((event.target as HTMLSelectElement).value));
  }

  changeSort(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.table().sortBy(select.value);
    select.value = '';
  }
}
