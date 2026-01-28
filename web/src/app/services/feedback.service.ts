import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  FeedbackListResponse,
  FeedbackItemResponse,
  FeedbackFilters,
  StatsResponse,
} from '../models/feedback.model';

/**
 * Service for interacting with the Feedback Worker API
 */
@Injectable({
  providedIn: 'root',
})
export class FeedbackService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api';

  /**
   * Get a paginated list of feedback items with optional filters
   */
  getFeedbackList(
    filters: FeedbackFilters = {},
    limit: number = 20,
    cursor?: string
  ): Observable<FeedbackListResponse> {
    let params = new HttpParams().set('limit', limit.toString());

    if (cursor) {
      params = params.set('cursor', cursor);
    }

    // Add filter params
    if (filters.source) {
      params = params.set('source', filters.source);
    }
    if (filters.category) {
      params = params.set('category', filters.category);
    }
    if (filters.urgency) {
      params = params.set('urgency', filters.urgency);
    }
    if (filters.sentiment) {
      params = params.set('sentiment', filters.sentiment);
    }
    if (filters.theme) {
      params = params.set('theme', filters.theme);
    }
    if (filters.product_area) {
      params = params.set('product_area', filters.product_area);
    }
    if (filters.from) {
      params = params.set('from', filters.from);
    }
    if (filters.to) {
      params = params.set('to', filters.to);
    }
    if (filters.q) {
      params = params.set('q', filters.q);
    }

    return this.http.get<FeedbackListResponse>(`${this.baseUrl}/feedback`, {
      params,
    });
  }

  /**
   * Get a single feedback item by ID
   */
  getFeedbackById(id: string): Observable<FeedbackItemResponse> {
    return this.http.get<FeedbackItemResponse>(`${this.baseUrl}/feedback/${id}`);
  }

  /**
   * Get theme statistics
   */
  getThemeStats(
    from?: string,
    to?: string,
    limit: number = 20
  ): Observable<StatsResponse> {
    let params = new HttpParams().set('limit', limit.toString());
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);

    return this.http.get<StatsResponse>(`${this.baseUrl}/stats/themes`, {
      params,
    });
  }

  /**
   * Get product area statistics
   */
  getProductAreaStats(
    from?: string,
    to?: string,
    limit: number = 20
  ): Observable<StatsResponse> {
    let params = new HttpParams().set('limit', limit.toString());
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);

    return this.http.get<StatsResponse>(`${this.baseUrl}/stats/product-areas`, {
      params,
    });
  }

  /**
   * Reprocess a feedback item (re-run AI enrichment)
   */
  reprocessFeedback(id: string): Observable<{ message: string; id: string }> {
    return this.http.post<{ message: string; id: string }>(
      `/admin/reprocess/${id}`,
      {}
    );
  }
}
