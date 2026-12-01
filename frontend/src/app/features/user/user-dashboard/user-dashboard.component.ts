
import {
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';

import { HttpClient } from '@angular/common/http';

import { AuthService } from '../../../core/services/auth.service';
import { TaskService } from '../../../core/services/task.service';
import { Filter, Task } from '../../../core/models/models';

import { NavbarComponent } from '../../../shared/components/navbar/navbar.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { TaskFormComponent } from '../../../shared/components/task-form/task-form.component';
import { TaskListComponent } from '../../../shared/components/task-list/task-list.component';
import { CommonModule, TitleCasePipe } from '@angular/common';
interface PlannerScheduleItem {
  taskId: number;
  taskTitle: string;
  start: string;
  end: string;
  estimatedMinutes: number;
  reason: string;
}

interface PlannerUnscheduledItem {
  taskId: number;
  taskTitle: string;
  reason: string;
}

interface PlannerResult {
  summary: string;
  schedule: PlannerScheduleItem[];
  unscheduled: PlannerUnscheduledItem[];
  tips: string[];
}

interface PlannerResponse {
  provider: 'gemini' | 'groq';
  model: string;
  durationMs: number;
  targetDate: string;
  availableMinutes: number;
  taskCount: number;
  plan: PlannerResult;
}

@Component({
  selector: 'app-user-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    TitleCasePipe,
    NavbarComponent,
    StatCardComponent,
    TaskFormComponent,
    TaskListComponent,
  ],
  template: `
    <app-navbar />

    <main class="shell stack">
      <h1>Your tasks</h1>

      <section class="stats">
        <app-stat-card label="Total" [value]="mine().length" />
        <app-stat-card label="Pending" [value]="pendingCount()" />
        <app-stat-card
          label="Completed"
          [value]="mine().length - pendingCount()"
        />
      </section>

      <!-- AI Daily Planner -->
      <section class="planner-panel">
        <div class="planner-heading">
          <div>
            <h2>AI Daily Planner</h2>
            <p>
              Generate a realistic schedule from your pending tasks.
            </p>
          </div>

          <span class="planner-badge">AI</span>
        </div>

        <div class="planner-controls">
          <label>
            AI Provider
            <select
              [value]="provider()"
              (change)="provider.set($any($event.target).value)"
            >
              <option value="gemini">Google Gemini</option>
              <option value="groq">Groq</option>
            </select>
          </label>

          <label>
            Available time
            <select
              [value]="availableHours()"
              (change)="availableHours.set(+$any($event.target).value)"
            >
              <option [value]="2">2 hours</option>
              <option [value]="4">4 hours</option>
              <option [value]="6">6 hours</option>
              <option [value]="8">8 hours</option>
              <option [value]="10">10 hours</option>
              <option [value]="12">12 hours</option>
              <option [value]="16">16 hours</option>
            </select>
          </label>

          <label>
            Plan date
            <input
              type="date"
              [value]="targetDate()"
              (change)="targetDate.set($any($event.target).value)"
            />
          </label>
        </div>

        <div class="planner-actions">
          <button
            type="button"
            class="planner-button"
            [disabled]="plannerLoading() || pendingCount() === 0"
            (click)="generatePlan()"
          >
            @if (plannerLoading()) {
              Generating schedule...
            } @else {
              Generate Schedule
            }
          </button>

          @if (plannerResult()) {
            <button
              type="button"
              class="planner-secondary"
              (click)="clearPlan()"
            >
              Clear preview
            </button>
          }
        </div>

        @if (pendingCount() === 0) {
          <p class="planner-muted">
            Add some pending tasks before generating your schedule.
          </p>
        }

        @if (plannerLoading()) {
          <p class="planner-muted">
            Asking {{ provider() === 'gemini' ? 'Gemini' : 'Groq' }}
            to organize your tasks...
          </p>
        }

        @if (plannerError()) {
          <div class="planner-error">
            {{ plannerError() }}
          </div>
        }

        @if (plannerResult(); as result) {
          <div class="planner-result">
            <div class="planner-result-header">
              <h3>Your proposed schedule</h3>
              <span>
                {{ result.durationMs }} ms
              </span>
            </div>

            <p class="planner-summary">
              {{ result.plan.summary }}
            </p>

            <p class="planner-muted">
              Provider: {{ result.provider | titlecase }}
              · Model: {{ result.model }}
              · Tasks: {{ result.taskCount }}
            </p>

            @if (result.plan.schedule.length > 0) {
              <div class="planner-schedule">
                @for (
                  item of result.plan.schedule;
                  track item.taskId
                ) {
                  <article class="planner-task">
                    <div class="planner-task-time">
                      {{ item.start }} – {{ item.end }}
                    </div>

                    <div class="planner-task-content">
                      <strong>{{ item.taskTitle }}</strong>

                      <p>
                        Estimated:
                        {{ item.estimatedMinutes }} minutes
                      </p>

                      @if (item.reason) {
                        <p>{{ item.reason }}</p>
                      }
                    </div>
                  </article>
                }
              </div>
            } @else {
              <p class="planner-muted">
                The AI did not schedule any tasks.
              </p>
            }

            @if (result.plan.unscheduled.length > 0) {
              <div class="planner-unscheduled">
                <h3>Tasks not scheduled</h3>

                @for (
                  item of result.plan.unscheduled;
                  track item.taskId
                ) {
                  <div class="planner-unscheduled-item">
                    <strong>{{ item.taskTitle }}</strong>
                    <p>{{ item.reason }}</p>
                  </div>
                }
              </div>
            }

            @if (result.plan.tips.length > 0) {
              <div class="planner-tips">
                <h3>Planning tips</h3>

                <ul>
                  @for (tip of result.plan.tips; track $index) {
                    <li>{{ tip }}</li>
                  }
                </ul>
              </div>
            }

            <p class="planner-disclaimer">
              This is an AI-generated preview. Your tasks have not
              been modified.
            </p>
          </div>
        }
      </section>

      <!-- Existing task form -->
      <app-task-form
        [task]="editing()"
        (save)="onSave($event)"
        (cancel)="editing.set(null)"
      />

      <!-- Existing filters -->
      <div class="tabs" role="tablist">
        @for (f of filters; track f) {
          <button
            class="tab"
            role="tab"
            [class.on]="filter() === f"
            [attr.aria-selected]="filter() === f"
            (click)="filter.set(f)"
          >
            {{ f[0].toUpperCase() + f.slice(1) }}
          </button>
        }
      </div>

      <!-- Existing task list -->
      <app-task-list
        [tasks]="visible()"
        [emptyText]="emptyText()"
        (toggle)="tasks.toggle($event)"
        (edit)="editing.set($event)"
        (remove)="remove($event)"
      />
    </main>
  `,
  styles: `
    .planner-panel {
      padding: 24px;
      border: 1px solid var(--border, #e5e7eb);
      border-radius: 16px;
      background: var(--surface, #ffffff);
      color: var(--text, #111827);
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .planner-heading {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }

    .planner-heading h2 {
      margin: 0 0 6px;
      font-size: 1.35rem;
    }

    .planner-heading p {
      margin: 0;
      color: var(--muted, #6b7280);
    }

    .planner-badge {
      padding: 5px 10px;
      border-radius: 20px;
      background: #eef2ff;
      color: #4338ca;
      font-size: 0.8rem;
      font-weight: 700;
    }

    .planner-controls {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }

    .planner-controls label {
      display: flex;
      flex-direction: column;
      gap: 7px;
      font-size: 0.9rem;
      font-weight: 600;
    }

    .planner-controls select,
    .planner-controls input {
      width: 100%;
      min-width: 0;
      padding: 10px;
      border: 1px solid var(--border, #d1d5db);
      border-radius: 8px;
      background: var(--surface, #ffffff);
      color: inherit;
      font: inherit;
    }

    .planner-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }

    .planner-button,
    .planner-secondary {
      padding: 11px 16px;
      border: 0;
      border-radius: 9px;
      cursor: pointer;
      font: inherit;
      font-weight: 600;
    }

    .planner-button {
      background: #4f46e5;
      color: white;
    }

    .planner-button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .planner-secondary {
      background: var(--surface, #ffffff);
      color: inherit;
      border: 1px solid var(--border, #d1d5db);
    }

    .planner-muted {
      color: var(--muted, #6b7280);
      font-size: 0.9rem;
      margin: 0;
      overflow-wrap: anywhere;
    }

    .planner-error {
      padding: 12px;
      border-radius: 8px;
      background: #fef2f2;
      color: #991b1b;
      overflow-wrap: anywhere;
    }

    .planner-result {
      border-top: 1px solid var(--border, #e5e7eb);
      padding-top: 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .planner-result-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }

    .planner-result-header h3 {
      margin: 0;
      font-size: 1.1rem;
    }

    .planner-result-header span {
      font-size: 0.85rem;
      color: var(--muted, #6b7280);
    }

    .planner-summary {
      margin: 0;
      line-height: 1.6;
    }

    .planner-schedule {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .planner-task {
      display: grid;
      grid-template-columns: 110px minmax(0, 1fr);
      gap: 14px;
      padding: 14px;
      border: 1px solid var(--border, #e5e7eb);
      border-radius: 10px;
    }

    .planner-task-time {
      font-weight: 700;
      color: #4f46e5;
      font-variant-numeric: tabular-nums;
    }

    .planner-task-content strong {
      overflow-wrap: anywhere;
    }

    .planner-task-content p {
      margin: 6px 0 0;
      color: var(--muted, #6b7280);
      font-size: 0.9rem;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    .planner-unscheduled,
    .planner-tips {
      padding: 14px;
      border-radius: 10px;
      background: var(--surface-muted, #f9fafb);
    }

    .planner-unscheduled h3,
    .planner-tips h3 {
      margin: 0 0 10px;
      font-size: 1rem;
    }

    .planner-unscheduled-item {
      margin-top: 10px;
    }

    .planner-unscheduled-item p {
      margin: 4px 0 0;
      color: var(--muted, #6b7280);
      font-size: 0.9rem;
    }

    .planner-tips ul {
      margin: 0;
      padding-left: 20px;
      line-height: 1.7;
    }

    .planner-disclaimer {
      margin: 0;
      color: var(--muted, #6b7280);
      font-size: 0.85rem;
    }

    @media (max-width: 700px) {
      .planner-controls {
        grid-template-columns: 1fr;
      }

      .planner-task {
        grid-template-columns: 1fr;
        gap: 8px;
      }
    }
  `,
})
export class UserDashboardComponent implements OnInit {
  private auth = inject(AuthService);
  private http = inject(HttpClient);

  tasks = inject(TaskService);

  filters: Filter[] = ['all', 'pending', 'completed'];

  filter = signal<Filter>('all');
  editing = signal<Task | null>(null);

  // Planner state
  provider = signal<'gemini' | 'groq'>('groq');
  availableHours = signal<number>(8);
  targetDate = signal<string>(this.getLocalDate());

  plannerLoading = signal(false);
  plannerError = signal('');
  plannerResult = signal<PlannerResponse | null>(null);

  private readonly plannerApiUrl = 'http://localhost:3000/api/ai/planner';

  ngOnInit() {
    const user = this.auth.currentUser();

    if (user) {
      this.tasks.load(user.id);
    }
  }

  mine = computed(() =>
    this.tasks.forUser(this.auth.currentUser()?.id ?? '')
  );

  pendingCount = computed(() =>
    this.mine().filter((task) => task.status === 'pending').length
  );

  visible = computed(() =>
    this.filter() === 'all'
      ? this.mine()
      : this.mine().filter((task) => task.status === this.filter())
  );

  emptyText = computed(() =>
    this.filter() === 'all'
      ? 'No tasks yet. Add your first one above.'
      : `No ${this.filter()} tasks.`
  );

  generatePlan() {
    if (this.plannerLoading()) {
      return;
    }

    if (this.pendingCount() === 0) {
      this.setPlannerError('Add pending tasks before generating a plan.');
      return;
    }

    this.plannerLoading.set(true);
    this.plannerError.set('');
    this.plannerResult.set(null);

    const payload = {
      provider: this.provider(),
      availableMinutes: this.availableHours() * 60,
      targetDate: this.targetDate(),
    };

    this.http
      .post<PlannerResponse>(this.plannerApiUrl, payload)
      .subscribe({
        next: (response) => {
          this.plannerResult.set(response);
          this.plannerLoading.set(false);
        },
        error: (error) => {
          const message =
            error?.error?.error ||
            error?.message ||
            'Unable to generate the planner.';

          this.plannerError.set(message);
          this.plannerLoading.set(false);
        },
      });
  }

  clearPlan() {
    this.plannerResult.set(null);
    this.plannerError.set('');
  }

  private setPlannerError(message: string) {
  this.plannerError.set(message);
}

  private getLocalDate(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  onSave(value: { title: string; description: string }) {
    const existing = this.editing();

    if (existing) {
      this.tasks.update(existing.id, value);
      this.editing.set(null);
    } else {
      this.tasks.add(
        this.auth.currentUser()!.id,
        value.title,
        value.description
      );
    }
  }

  remove(id: string) {
    if (confirm('Delete this task?')) {
      this.tasks.remove(id);
    }
  }
}
