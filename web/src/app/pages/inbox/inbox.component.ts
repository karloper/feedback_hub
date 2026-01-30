import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, takeUntil, debounceTime, distinctUntilChanged } from 'rxjs';

import { FeedbackService } from '../../services/feedback.service';
import {
  FeedbackItem,
  FeedbackFilters,
  PageInfo,
  Category,
  Urgency,
  Sentiment,
  SOURCES,
  CATEGORIES,
  URGENCIES,
  SENTIMENTS,
} from '../../models/feedback.model';

@Component({
  selector: 'app-inbox',
  standalone: true,
  imports: [CommonModule, FormsModule, TitleCasePipe],
  templateUrl: './inbox.component.html',
  styleUrl: './inbox.component.css',
})
export class InboxComponent implements OnInit, OnDestroy {
  private readonly feedbackService = inject(FeedbackService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();
  private readonly searchSubject$ = new Subject<string>();

  // Data
  items: FeedbackItem[] = [];
  pageInfo: PageInfo | null = null;

  // Filter options
  readonly sources = SOURCES;
  readonly categories = CATEGORIES;
  readonly urgencies = URGENCIES;
  readonly sentiments = SENTIMENTS;
  productAreas: string[] = [];

  // Current filters
  filters: FeedbackFilters = {};
  searchQuery = '';

  // Pagination
  readonly pageSize = 20;
  cursors: string[] = []; // Stack of cursors for back navigation
  currentCursor?: string;

  // UI state
  loading = false;
  error: string | null = null;

  ngOnInit(): void {
    // Load product areas for filter dropdown
    this.loadProductAreas();

    // Setup debounced search
    this.searchSubject$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe((query) => {
        this.filters.q = query || undefined;
        this.resetPagination();
        this.updateUrlAndLoad();
      });

    // Subscribe to route query params
    this.route.queryParams.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.loadFiltersFromParams(params);
      this.loadFeedback();
    });
  }

  private loadProductAreas(): void {
    this.feedbackService
      .getProductAreaStats(undefined, undefined, 100)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.productAreas = response.stats.map((stat) => stat.value);
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Load filters from URL query parameters
   */
  private loadFiltersFromParams(params: Record<string, string>): void {
    this.filters = {};
    this.searchQuery = '';

    if (params['source']) {
      this.filters.source = params['source'];
    }
    if (params['category'] && CATEGORIES.includes(params['category'] as Category)) {
      this.filters.category = params['category'] as Category;
    }
    if (params['urgency'] && URGENCIES.includes(params['urgency'] as Urgency)) {
      this.filters.urgency = params['urgency'] as Urgency;
    }
    if (params['sentiment'] && SENTIMENTS.includes(params['sentiment'] as Sentiment)) {
      this.filters.sentiment = params['sentiment'] as Sentiment;
    }
    if (params['theme']) {
      this.filters.theme = params['theme'];
    }
    if (params['product_area']) {
      this.filters.product_area = params['product_area'];
    }
    if (params['from']) {
      this.filters.from = params['from'];
    }
    if (params['to']) {
      this.filters.to = params['to'];
    }
    if (params['q']) {
      this.filters.q = params['q'];
      this.searchQuery = params['q'];
    }
    if (params['cursor']) {
      this.currentCursor = params['cursor'];
    }
  }

  /**
   * Update URL with current filters and load data
   */
  private updateUrlAndLoad(): void {
    const queryParams: Record<string, string | undefined> = {};

    if (this.filters.source) queryParams['source'] = this.filters.source;
    if (this.filters.category) queryParams['category'] = this.filters.category;
    if (this.filters.urgency) queryParams['urgency'] = this.filters.urgency;
    if (this.filters.sentiment) queryParams['sentiment'] = this.filters.sentiment;
    if (this.filters.theme) queryParams['theme'] = this.filters.theme;
    if (this.filters.product_area) queryParams['product_area'] = this.filters.product_area;
    if (this.filters.from) queryParams['from'] = this.filters.from;
    if (this.filters.to) queryParams['to'] = this.filters.to;
    if (this.filters.q) queryParams['q'] = this.filters.q;
    if (this.currentCursor) queryParams['cursor'] = this.currentCursor;

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'replace',
    });
  }

  /**
   * Load feedback from API
   */
  private loadFeedback(): void {
    this.loading = true;
    this.error = null;

    this.feedbackService
      .getFeedbackList(this.filters, this.pageSize, this.currentCursor)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.items = response.items;
          this.pageInfo = response.page;
          this.loading = false;
        },
        error: (err) => {
          this.error = err.error?.error || err.message || 'Failed to load feedback';
          this.loading = false;
        },
      });
  }

  /**
   * Reset pagination when filters change
   */
  private resetPagination(): void {
    this.cursors = [];
    this.currentCursor = undefined;
  }

  /**
   * Handle filter change from dropdown
   */
  onFilterChange(filterName: keyof FeedbackFilters, value: string): void {
    if (value) {
      (this.filters as Record<string, string>)[filterName] = value;
    } else {
      delete this.filters[filterName];
    }
    this.resetPagination();
    this.updateUrlAndLoad();
  }

  /**
   * Handle search input
   */
  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchSubject$.next(input.value);
  }

  /**
   * Handle date filter change
   */
  onDateChange(field: 'from' | 'to', value: string): void {
    if (value) {
      // Convert date input (YYYY-MM-DD) to ISO string
      this.filters[field] = new Date(value).toISOString();
    } else {
      delete this.filters[field];
    }
    this.resetPagination();
    this.updateUrlAndLoad();
  }

  /**
   * Clear all filters
   */
  clearFilters(): void {
    this.filters = {};
    this.searchQuery = '';
    this.resetPagination();
    this.updateUrlAndLoad();
  }

  /**
   * Go to next page
   */
  nextPage(): void {
    if (this.pageInfo?.next_cursor) {
      if (this.currentCursor) {
        this.cursors.push(this.currentCursor);
      }
      this.currentCursor = this.pageInfo.next_cursor;
      this.updateUrlAndLoad();
    }
  }

  /**
   * Go to previous page
   */
  previousPage(): void {
    if (this.cursors.length > 0) {
      this.currentCursor = this.cursors.pop();
      this.updateUrlAndLoad();
    } else if (this.currentCursor) {
      this.currentCursor = undefined;
      this.updateUrlAndLoad();
    }
  }

  /**
   * Check if we can go to previous page
   */
  get canGoPrevious(): boolean {
    return this.cursors.length > 0 || !!this.currentCursor;
  }

  /**
   * Check if we can go to next page
   */
  get canGoNext(): boolean {
    return !!this.pageInfo?.has_more;
  }

  /**
   * Get active filter count
   */
  get activeFilterCount(): number {
    return Object.keys(this.filters).length;
  }

  /**
   * Format date for display
   */
  formatDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  /**
   * Format category for display
   */
  formatCategory(category: Category | null): string {
    if (!category) return 'Pending';
    return category.replace('_', ' ');
  }

  /**
   * Truncate text for preview
   */
  truncate(text: string | null, maxLength: number = 100): string {
    if (!text) return '';
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  }

  /**
   * Get date value for input (YYYY-MM-DD format)
   */
  getDateInputValue(isoString: string | undefined): string {
    if (!isoString) return '';
    return isoString.split('T')[0];
  }

  /**
   * Navigate to feedback detail page
   */
  openItem(item: FeedbackItem): void {
    this.router.navigate(['/feedback', item.id]);
  }
}
