import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { buildFolderTree, TaskFolder, TaskFolderNode } from '../../../../core/services/task.models';
import { SidePanelRef } from '../../../../shared/side-panel/side-panel.models';

/** Chosen destination: a folder, or `null` for "no folder" / the top level. */
export interface MoveTarget {
  folderId: number | null;
}

/**
 * Side panel picking the folder a task (or a folder) is moved to. Folders in `excludedIds`
 * (the moved folder and its subfolders) cannot be picked. Closes with the {@link MoveTarget}.
 */
@Component({
  selector: 'app-move-to-panel',
  templateUrl: './move-to-panel.html',
})
export class MoveToPanel {
  protected readonly ref = inject<SidePanelRef<MoveTarget>>(SidePanelRef);

  readonly folders = input.required<readonly TaskFolder[]>();
  /** Current folder of the moved item (`null` = none / top level). */
  readonly currentId = input<number | null>(null);
  /** Folders that cannot be picked. */
  readonly excludedIds = input<readonly number[]>([]);
  /** Label of the `null` choice: "No folder" for a task, "Top level" for a folder. */
  readonly noneLabel = input('No folder');
  /** Explanation under the list (e.g. a subtask becomes a root task). */
  readonly hint = input<string | null>(null);

  protected readonly selected = linkedSignal<number | null>(() => this.currentId());

  /** Folders in tree order, with their depth. */
  protected readonly rows = computed(() => {
    const rows: TaskFolderNode[] = [];
    const walk = (nodes: TaskFolderNode[]) => {
      for (const node of nodes) {
        rows.push(node);
        walk(node.children);
      }
    };
    walk(buildFolderTree(this.folders()));
    return rows;
  });

  protected isExcluded(id: number): boolean {
    return this.excludedIds().includes(id);
  }

  protected confirm(): void {
    this.ref.close({ folderId: this.selected() });
  }
}
