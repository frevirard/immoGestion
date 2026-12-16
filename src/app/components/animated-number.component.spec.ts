import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnimatedNumberComponent } from './animated-number.component';

describe('AnimatedNumberComponent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('attend que la moitié du compteur soit visible, puis atteint la valeur exacte', () => {
    let notify!: IntersectionObserverCallback;
    const disconnect = vi.fn();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { notify = callback; }
      observe() {}
      disconnect = disconnect;
    });

    let nextFrame!: FrameRequestCallback;
    const request = vi.fn((callback: FrameRequestCallback) => {
      if (callback.name === 'tick') nextFrame = callback;
      return 1;
    });
    vi.stubGlobal('requestAnimationFrame', request);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const fixture = TestBed.createComponent(AnimatedNumberComponent);
    fixture.componentRef.setInput('appAnimatedNumber', 80);
    fixture.detectChanges();
    fixture.detectChanges();
    const displayed = fixture.nativeElement.querySelector('[aria-hidden]');
    expect(displayed.textContent).toBe('0');
    expect(fixture.nativeElement.querySelector('.accessible-value').textContent).toBe('80');

    notify([{ isIntersecting: true, intersectionRatio: 0.25 } as IntersectionObserverEntry], {} as IntersectionObserver);
    fixture.detectChanges();
    expect(nextFrame).toBeUndefined();

    notify([{ isIntersecting: true, intersectionRatio: 0.5 } as IntersectionObserverEntry], {} as IntersectionObserver);
    fixture.detectChanges();
    nextFrame(0);
    nextFrame(1000);
    fixture.detectChanges();
    expect(displayed.textContent).toBe('70');
    nextFrame(2000);
    fixture.detectChanges();
    expect(displayed.textContent).toBe('80');
  });

  it('affiche immédiatement le montant lorsque la réduction des animations est activée', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const observer = vi.fn();
    vi.stubGlobal('IntersectionObserver', observer);

    const fixture = TestBed.createComponent(AnimatedNumberComponent);
    fixture.componentRef.setInput('appAnimatedNumber', -12000);
    fixture.componentRef.setInput('currency', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-hidden]').textContent).toBe('-12 000 F CFA');
    expect(observer).not.toHaveBeenCalled();
  });
});
