import { Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NotificationService } from '../../../../core/notifications/notification.service';
import { TaskService } from '../../../../core/services/task.service';
import { saveBlob } from '../../../../shared/files/files';
import { SidePanelRef } from '../../../../shared/side-panel/side-panel.models';

/** `yyyy-MM-dd` of a local date. */
function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Day range shortcut of the export form. */
interface RangePreset {
  label: string;
  range: () => { from: Date; to: Date };
}

const PRESETS: readonly RangePreset[] = [
  {
    label: 'This week',
    range: () => {
      const now = new Date();
      const monday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - ((now.getDay() + 6) % 7),
      );
      return {
        from: monday,
        to: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6),
      };
    },
  },
  {
    label: 'Last week',
    range: () => {
      const now = new Date();
      const monday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - ((now.getDay() + 6) % 7) - 7,
      );
      return {
        from: monday,
        to: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6),
      };
    },
  },
  {
    label: 'This month',
    range: () => {
      const now = new Date();
      return {
        from: new Date(now.getFullYear(), now.getMonth(), 1),
        to: new Date(now.getFullYear(), now.getMonth() + 1, 0),
      };
    },
  },
  {
    label: 'Last month',
    range: () => {
      const now = new Date();
      return {
        from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
        to: new Date(now.getFullYear(), now.getMonth(), 0),
      };
    },
  },
  {
    label: 'This year',
    range: () => {
      const now = new Date();
      return { from: new Date(now.getFullYear(), 0, 1), to: new Date(now.getFullYear(), 11, 31) };
    },
  },
];

/**
 * Side panel exporting the time booked on a project's tasks to an Excel file, between two
 * days (both included). Closes once the file is downloaded.
 */
@Component({
  selector: 'app-time-export-panel',
  templateUrl: './time-export-panel.html',
})
export class TimeExportPanel {
  private readonly service = inject(TaskService);
  private readonly notifications = inject(NotificationService);
  protected readonly ref = inject<SidePanelRef<boolean>>(SidePanelRef);

  readonly projectCode = input.required<string>();

  protected readonly presets = PRESETS;
  protected readonly from = signal(isoDay(PRESETS[2].range().from));
  protected readonly to = signal(isoDay(PRESETS[2].range().to));
  protected readonly exporting = signal(false);

  protected readonly error = computed(() => {
    if (!this.from() || !this.to()) return 'Pick both days.';
    return this.from() > this.to() ? 'The start day must not be after the end day.' : null;
  });

  protected isActive(preset: RangePreset): boolean {
    const { from, to } = preset.range();
    return isoDay(from) === this.from() && isoDay(to) === this.to();
  }

  protected apply(preset: RangePreset): void {
    const { from, to } = preset.range();
    this.from.set(isoDay(from));
    this.to.set(isoDay(to));
  }

  protected async export(event: Event): Promise<void> {
    event.preventDefault();
    if (this.error() || this.exporting()) return;
    const [project, from, to] = [this.projectCode(), this.from(), this.to()];
    this.exporting.set(true);
    try {
      const blob = await firstValueFrom(this.service.exportTime(project, from, to));
      saveBlob(blob, `${project}_time_${from}_${to}.xlsx`);
      this.notifications.success('Time exported', `${from} → ${to}`);
      this.ref.close(true);
    } catch {
      // Error already notified by errorInterceptor.
    } finally {
      this.exporting.set(false);
    }
  }
}
