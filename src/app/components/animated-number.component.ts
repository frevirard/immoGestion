import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

const COUNT_DURATION = 2000;
const numberFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const moneyFormat = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'XOF',
  maximumFractionDigits: 0,
});

@Component({
  selector: '[appAnimatedNumber]',
  template: `
    <span aria-hidden="true">{{ visibleText() }}</span>
    <span class="accessible-value">{{ finalText() }}</span>
  `,
  styles: `
    :host { font-variant-numeric: tabular-nums; }
    .accessible-value {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class AnimatedNumberComponent {
  readonly value = input.required<number>({ alias: 'appAnimatedNumber' });
  readonly currency = input(false);
  readonly suffix = input('');

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly state = signal<'static' | 'waiting' | 'visible'>('static');
  private readonly displayed = signal(0);

  protected readonly visibleText = computed(() =>
    this.format(this.state() === 'static' ? this.value() : this.displayed()),
  );
  protected readonly finalText = computed(() => this.format(this.value()));

  constructor() {
    afterNextRender(() => {
      if (typeof IntersectionObserver !== 'function' ||
          typeof requestAnimationFrame !== 'function' ||
          globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return;
      }

      this.state.set('waiting');
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
          observer.disconnect();
          this.state.set('visible');
        }
      }, { threshold: 0.5 });
      observer.observe(this.element.nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });

    effect((onCleanup) => {
      if (this.state() !== 'visible') return;

      const target = this.value();
      const start = untracked(this.displayed);
      if (start === target) return;

      let startTime: number | undefined;
      let frame: number;
      const tick: FrameRequestCallback = (timestamp) => {
        startTime ??= timestamp;
        const progress = Math.min((timestamp - startTime) / COUNT_DURATION, 1);
        const eased = 1 - (1 - progress) ** 3;
        this.displayed.set(progress === 1 ? target : start + (target - start) * eased);
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }

  private format(value: number): string {
    const format = this.currency() ? moneyFormat : numberFormat;
    const text = format.format(value);
    return (this.currency() ? text.replace(/[\u00A0\u202F]/g, ' ') : text) + this.suffix();
  }
}
