import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule, TitleCasePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, takeUntil, switchMap, timer } from 'rxjs';

import { FeedbackService } from '../../services/feedback.service';
import { FeedbackItem, EnrichmentStatus } from '../../models/feedback.model';

@Component({
  selector: 'app-feedback-detail',
  standalone: true,
  imports: [CommonModule, TitleCasePipe],
  templateUrl: './feedback-detail.component.html',
  styleUrl: './feedback-detail.component.css',
})
export class FeedbackDetailComponent implements OnInit, OnDestroy {
  private readonly feedbackService = inject(FeedbackService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();

  item: FeedbackItem | null = null;
  loading = true;
  error: string | null = null;
  reprocessing = false;
  reprocessMessage: string | null = null;
  backRoute = '/inbox';
  backLabel = 'Back to Inbox';

  ngOnInit(): void {
    // Check where we came from
    this.route.queryParams.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      const from = params['from'];
      if (from === 'themes') {
        this.backRoute = '/themes';
        this.backLabel = 'Back to Themes';
      } else if (from === 'product-areas') {
        this.backRoute = '/product-areas';
        this.backLabel = 'Back to Product Areas';
      } else {
        this.backRoute = '/inbox';
        this.backLabel = 'Back to Inbox';
      }
    });

    this.route.params.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      const id = params['id'];
      if (id) {
        this.loadItem(id);
      }
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadItem(id: string): void {
    this.loading = true;
    this.error = null;

    this.feedbackService
      .getFeedbackById(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.item = response.item;
          this.loading = false;
        },
        error: (err) => {
          this.error = err.error?.error || err.message || 'Failed to load item';
          this.loading = false;
        },
      });
  }

  reprocess(): void {
    if (!this.item || this.reprocessing) return;

    this.reprocessing = true;
    this.reprocessMessage = null;

    this.feedbackService
      .reprocessFeedback(this.item.id)
      .pipe(
        takeUntil(this.destroy$),
        // Wait a bit then poll for updates
        switchMap((response) => {
          this.reprocessMessage = response.message;
          // Poll after 2 seconds to check for updates
          return timer(2000);
        }),
        switchMap(() => this.feedbackService.getFeedbackById(this.item!.id))
      )
      .subscribe({
        next: (response) => {
          this.item = response.item;
          this.reprocessing = false;
          // Check if still processing
          if (this.item.enrichment_status === 'pending' || this.item.enrichment_status === 'processing') {
            this.pollForCompletion();
          }
        },
        error: (err) => {
          this.reprocessMessage = err.error?.error || 'Failed to reprocess';
          this.reprocessing = false;
        },
      });
  }

  private pollForCompletion(): void {
    // Poll every 2 seconds until enrichment completes
    timer(2000, 2000)
      .pipe(
        takeUntil(this.destroy$),
        switchMap(() => this.feedbackService.getFeedbackById(this.item!.id))
      )
      .subscribe({
        next: (response) => {
          this.item = response.item;
          if (
            this.item.enrichment_status === 'complete' ||
            this.item.enrichment_status === 'error'
          ) {
            this.reprocessMessage = null;
            // Stop polling by completing
            this.destroy$.next();
          }
        },
      });
  }

  goBack(): void {
    this.router.navigate([this.backRoute]);
  }

  formatDate(dateString: string | null): string {
    if (!dateString) return '—';
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  formatMetadata(metadata: Record<string, unknown>): string {
    return JSON.stringify(metadata, null, 2);
  }

  getStatusClass(status: EnrichmentStatus): string {
    switch (status) {
      case 'complete':
        return 'status-complete';
      case 'error':
        return 'status-error';
      case 'processing':
        return 'status-processing';
      default:
        return 'status-pending';
    }
  }

  getConfidencePercent(confidence: number | null): string {
    if (confidence === null) return '—';
    return `${Math.round(confidence * 100)}%`;
  }
}
