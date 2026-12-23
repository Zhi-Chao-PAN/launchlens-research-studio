// @vitest-environment jsdom
// NotificationNavigation tests — no native desktop APIs or research network calls.
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotificationCenter } from './NotificationCenter';
import { NotificationNavigation } from './NotificationNavigation';
import { OPEN_RESEARCH_NOTIFICATION } from '@/lib/research/notification-navigation';
import { addNotification, getNotifications } from '@/lib/research/notification-store';
import {
  checkPendingNotifications, getPendingNotifications, registerPendingNotification,
  showResearchCompleteNotification,
} from '@/lib/research/notifications';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

class DesktopNotice {
  static permission = 'granted';
  static requestPermission = vi.fn();
  static created: DesktopNotice[] = [];
  close = vi.fn();
  onclick: (() => void) | null = null;
  constructor() {
    DesktopNotice.created.push(this);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Notification', DesktopNotice);
  vi.stubGlobal('fetch', vi.fn());
  vi.spyOn(window, 'focus').mockImplementation(() => {});
  DesktopNotice.created = [];
  DesktopNotice.permission = 'granted';
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it.each(['completed', 'failed'] as const)('opens the same report once for a %s desktop click', async status => {
  await act(async () => {
    render(<StrictMode><NotificationNavigation /><NotificationNavigation /><NotificationCenter /></StrictMode>);
  });
  expect(DesktopNotice.created).toHaveLength(0);
  expect(DesktopNotice.requestPermission).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  act(() => showResearchCompleteNotification('run_42-A', 'Synthetic fixture', status));
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
  const href = screen.getByRole('link', { name: 'Research ' + (status === 'completed' ? 'complete' : 'failed') })
    .getAttribute('href');
  expect(href).toBe('/research/run_42-A');
  expect(DesktopNotice.created).toHaveLength(1);
  const [notice] = DesktopNotice.created;
  const click = notice.onclick!;
  click();
  click();
  act(() => vi.advanceTimersByTime(5100));
  expect(notice.close).toHaveBeenCalledOnce();
  expect(window.focus).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledExactlyOnceWith(href);
});

it('ignores clicks after automatic dismissal', () => {
  render(<NotificationNavigation />);
  showResearchCompleteNotification('valid-run', 'Fixture');
  const [notice] = DesktopNotice.created;
  const lateClick = notice.onclick!;
  vi.advanceTimersByTime(5000);
  lateClick();
  expect(notice.close).toHaveBeenCalledOnce();
  expect(push).not.toHaveBeenCalled();
});

it('keeps in-app notices available without requesting desktop permission', () => {
  DesktopNotice.permission = 'denied';
  showResearchCompleteNotification('run_1', 'Fixture');
  expect(getNotifications()[0].link).toBe('/research/run_1');
  expect(DesktopNotice.created).toHaveLength(0);
  expect(DesktopNotice.requestPermission).not.toHaveBeenCalled();
});

it('rejects invalid IDs from pending storage, desktop calls and client events', async () => {
  const { unmount } = render(<NotificationNavigation />);
  const badIds = ['', '.', '..', 'a/b', 'a%2Fb', 'a?query', 'a#intro', 'x'.repeat(129), 'a\n'];
  const dispatch = (runId: unknown) => window.dispatchEvent(
    new CustomEvent(OPEN_RESEARCH_NOTIFICATION, { detail: { runId }, cancelable: true }),
  );
  for (const id of badIds) {
    registerPendingNotification(id, 'Fixture');
    showResearchCompleteNotification(id, 'Fixture');
    dispatch(id);
  }
  expect(getPendingNotifications()).toEqual([]);
  localStorage.setItem('launchlens:pending-notifs', JSON.stringify(
    badIds.map(runId => ({ runId, createdAt: 1, query: 'Fixture' })),
  ));
  await checkPendingNotifications();
  expect(fetch).not.toHaveBeenCalled();
  expect(getNotifications()).toEqual([]);
  expect(DesktopNotice.created).toHaveLength(0);
  unmount();
  dispatch('valid-id');
  expect(push).not.toHaveBeenCalled();
});

it('retains safe legacy links and leaves damaged entries as readable text', async () => {
  for (const record of [
    { title: 'Legacy', link: '/research/legacy_1' },
    { title: 'Conflict', link: '/research/different', metadata: { runId: 'run_1' } },
    { title: 'Incorrect destination', link: '/research/../admin' },
    { title: 'Invalid ID', link: '/research/valid', metadata: { runId: '../' } },
  ]) addNotification({ type: 'research-complete', body: 'Fixture', ...record });
  await act(async () => { render(<NotificationCenter />); });
  fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
  expect(screen.getByRole('link', { name: 'Legacy' }).getAttribute('href')).toBe('/research/legacy_1');
  for (const name of ['Conflict', 'Incorrect destination', 'Invalid ID']) {
    expect(screen.getByText(name)).toBeTruthy();
    expect(screen.queryByRole('link', { name })).toBeNull();
  }
});
