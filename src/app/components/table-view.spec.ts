import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TablePaginationComponent, TableSortHeaderComponent, TableView } from './table-view';

@Component({
  imports: [TablePaginationComponent, TableSortHeaderComponent],
  template: `
    <table>
      <thead><tr><th [appTableSort]="table" sortKey="Montant"></th></tr></thead>
      <tbody>
        @for (amount of table.rows(); track amount) {
          <tr><td>{{ amount }}</td></tr>
        }
      </tbody>
    </table>
    <app-table-pagination [table]="table" />
  `,
})
class TableTestComponent {
  readonly amounts = signal([100, 8, 24, 2, 31, 4]);
  readonly table = new TableView(() => this.amounts(), { 'Montant': (amount) => amount });
}

describe('TableView', () => {
  it('sorts the full data set before paginating and supports the configured page sizes', () => {
    const fixture = TestBed.createComponent(TableTestComponent);
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const rows = () => Array.from(host.querySelectorAll('td'), (cell) => Number(cell.textContent));
    const header = host.querySelector('th')!;
    const sort = header.querySelector('button')!;
    const size = host.querySelector<HTMLSelectElement>('select')!;

    expect(rows()).toEqual([100, 8, 24, 2, 31]);
    expect(size.value).toBe('5');
    expect(Array.from(size.options, (option) => option.value)).toEqual(['5', '10', '20', '50', '100']);

    sort.click();
    fixture.detectChanges();
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    expect(rows()).toEqual([2, 4, 8, 24, 31]);

    host.querySelector<HTMLButtonElement>('.table-page-buttons button:last-child')!.click();
    fixture.detectChanges();
    expect(rows()).toEqual([100]);

    sort.click();
    fixture.detectChanges();
    expect(header.getAttribute('aria-sort')).toBe('descending');
    expect(rows()).toEqual([100, 31, 24, 8, 4]);

    size.value = '10';
    size.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(rows()).toEqual([100, 31, 24, 8, 4, 2]);
  });
});
