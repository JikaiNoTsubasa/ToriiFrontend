import { Component, computed, input } from '@angular/core';
import { formatDuration } from '../../core/services/task.models';

/**
 * Time progress of a task: booked time against the estimate, overtime in red.
 * - no estimate → text only ("3h 20m booked");
 * - within the estimate → the track is the estimate, filled by the booked time;
 * - overtime → the track is the booked time: the estimate part, then the overtime part (red).
 *
 *   <app-time-progress [estimated]="task.estimatedMinutes" [booked]="task.rolledUpBookedMinutes" />
 */
@Component({
  selector: 'app-time-progress',
  templateUrl: './time-progress.html',
  host: { class: 'time-progress' },
})
export class TimeProgress {
  /** Estimate in minutes (`null` = not estimated). */
  readonly estimated = input<number | null>(null);
  /** Booked minutes (rolled up for a parent task). */
  readonly booked = input.required<number>();
  /** Hides the label (e.g. on board cards). */
  readonly compact = input(false);

  protected readonly overtime = computed(() => {
    const estimate = this.estimated();
    return estimate === null ? 0 : Math.max(0, this.booked() - estimate);
  });

  /** Width (%) of the in-budget part and of the overtime part of the track. */
  protected readonly widths = computed(() => {
    const estimate = this.estimated();
    const booked = this.booked();
    if (estimate === null || estimate === 0) {
      return { fill: 0, over: 0 };
    }
    if (booked <= estimate) {
      return { fill: (booked / estimate) * 100, over: 0 };
    }
    return { fill: (estimate / booked) * 100, over: ((booked - estimate) / booked) * 100 };
  });

  protected readonly label = computed(() => {
    const estimate = this.estimated();
    const booked = formatDuration(this.booked());
    if (estimate === null) {
      return `${booked} booked`;
    }
    const over = this.overtime();
    return `${booked} / ${formatDuration(estimate)}${over > 0 ? ` · +${formatDuration(over)}` : ''}`;
  });

  protected readonly tooltip = computed(() => {
    const estimate = this.estimated();
    const parts = [`Booked: ${formatDuration(this.booked())}`];
    parts.push(estimate === null ? 'No estimate' : `Estimate: ${formatDuration(estimate)}`);
    if (this.overtime() > 0) {
      parts.push(`Overtime: ${formatDuration(this.overtime())}`);
    }
    return parts.join(' · ');
  });
}
