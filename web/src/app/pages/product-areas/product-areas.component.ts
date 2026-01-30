import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Subject, takeUntil, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { FeedbackService } from '../../services/feedback.service';
import { GroupedStat, FeedbackItem } from '../../models/feedback.model';

interface StatWithExamples extends GroupedStat {
  examples: FeedbackItem[];
  loadingExamples: boolean;
  expanded: boolean;
}

@Component({
  selector: 'app-product-areas',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './product-areas.component.html',
  styleUrl: './product-areas.component.css',
})
export class ProductAreasComponent implements OnInit, OnDestroy {
  private readonly feedbackService = inject(FeedbackService);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();

  stats: StatWithExamples[] = [];
  totalItems = 0;
  loading = true;
  error: string | null = null;

  ngOnInit(): void {
    this.loadStats();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadStats(): void {
    this.loading = true;
    this.error = null;

    this.feedbackService
      .getProductAreaStats(undefined, undefined, 50)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.stats = response.stats.map((stat) => ({
            ...stat,
            examples: [],
            loadingExamples: false,
            expanded: false,
          }));
          this.totalItems = response.total_items;
          this.loading = false;
        },
        error: (err) => {
          this.error = err.error?.error || err.message || 'Failed to load product areas';
          this.loading = false;
        },
      });
  }

  toggleExpand(stat: StatWithExamples): void {
    stat.expanded = !stat.expanded;
    
    // Load examples if expanding and not already loaded
    if (stat.expanded && stat.examples.length === 0 && stat.top_example_ids.length > 0) {
      this.loadExamples(stat);
    }
  }

  private loadExamples(stat: StatWithExamples): void {
    stat.loadingExamples = true;

    const requests = stat.top_example_ids.slice(0, 3).map((id) =>
      this.feedbackService.getFeedbackById(id).pipe(
        map((response) => response.item),
        catchError(() => of(null))
      )
    );

    forkJoin(requests)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (items) => {
          stat.examples = items.filter((item): item is FeedbackItem => item !== null);
          stat.loadingExamples = false;
        },
        error: () => {
          stat.loadingExamples = false;
        },
      });
  }

  navigateToInbox(productArea: string): void {
    this.router.navigate(['/inbox'], {
      queryParams: { product_area: productArea },
    });
  }

  openItem(item: FeedbackItem): void {
    this.router.navigate(['/feedback', item.id], {
      queryParams: { from: 'product-areas' },
    });
  }

  getPercentage(count: number): number {
    if (this.totalItems === 0) return 0;
    return Math.round((count / this.totalItems) * 100);
  }

  truncate(text: string | null, maxLength: number = 120): string {
    if (!text) return '';
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  }
}
