# Third-party API Integrations Architecture

## Overview

The Third-party API Integrations Architecture provides a robust framework for integrating external services into Trip Sync v2. This includes travel booking APIs, mapping services, weather data, currency exchange, translation services, and social media platforms.

## Technology Stack

### Integration Framework
- **API Gateway**: Kong/Express Gateway for rate limiting and authentication
- **Integration Layer**: Node.js with Hono framework
- **Queue System**: BullMQ for async API calls
- **Caching**: Redis for response caching
- **Circuit Breaker**: Opossum for fault tolerance
- **Monitoring**: DataDog for API monitoring
- **Documentation**: OpenAPI/Swagger specs

## API Integration Categories

### 1. Travel Booking APIs

#### Flight Booking Integration
```typescript
// src/integrations/flights/amadeus-client.ts
import Amadeus from 'amadeus';
import { CircuitBreaker } from 'opossum';
import { Cache } from '@/lib/cache';
import { RateLimiter } from '@/lib/rate-limiter';

export class AmadeusFlightClient {
  private client: Amadeus;
  private cache = new Cache('amadeus', 3600); // 1 hour cache
  private rateLimiter = new RateLimiter({
    points: 100,
    duration: 1,
    blockDuration: 10
  });
  private circuitBreaker: CircuitBreaker;
  
  constructor() {
    this.client = new Amadeus({
      clientId: process.env.AMADEUS_CLIENT_ID,
      clientSecret: process.env.AMADEUS_CLIENT_SECRET,
      environment: process.env.NODE_ENV === 'production' ? 'production' : 'test'
    });
    
    this.circuitBreaker = new CircuitBreaker(this.searchFlightsRaw.bind(this), {
      timeout: 10000,
      errorThresholdPercentage: 50,
      resetTimeout: 30000
    });
  }
  
  async searchFlights(params: FlightSearchParams): Promise<FlightOffer[]> {
    // Check rate limit
    await this.rateLimiter.consume(params.userId);
    
    // Generate cache key
    const cacheKey = this.generateCacheKey('flight-search', params);
    
    // Check cache
    const cached = await this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }
    
    try {
      // Use circuit breaker for API call
      const response = await this.circuitBreaker.fire(params);
      
      // Transform response
      const flights = this.transformFlightData(response.data);
      
      // Cache results
      await this.cache.set(cacheKey, flights);
      
      // Track metrics
      await this.trackApiUsage('flight-search', params, response);
      
      return flights;
    } catch (error) {
      // Handle circuit breaker open
      if (error.code === 'EOPENBREAKER') {
        throw new Error('Flight search temporarily unavailable');
      }
      
      // Log error and throw
      await this.logApiError('flight-search', error);
      throw this.handleApiError(error);
    }
  }
  
  private async searchFlightsRaw(params: FlightSearchParams) {
    return this.client.shopping.flightOffersSearch.get({
      originLocationCode: params.origin,
      destinationLocationCode: params.destination,
      departureDate: params.departureDate,
      returnDate: params.returnDate,
      adults: params.adults,
      children: params.children,
      travelClass: params.class,
      currencyCode: params.currency,
      max: 50
    });
  }
  
  private transformFlightData(amadeusData: any): FlightOffer[] {
    return amadeusData.map((offer: any) => ({
      id: offer.id,
      price: {
        amount: parseFloat(offer.price.total),
        currency: offer.price.currency
      },
      segments: offer.itineraries.map(this.transformSegment),
      validatingAirlineCodes: offer.validatingAirlineCodes,
      bookingClass: offer.travelerPricings[0].fareDetailsBySegment[0].cabin,
      numberOfBookableSeats: offer.numberOfBookableSeats,
      lastTicketingDate: offer.lastTicketingDate
    }));
  }
}
```

#### Hotel Booking Integration
```typescript
// src/integrations/hotels/booking-com-client.ts
import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';

export class BookingComClient {
  private apiKey: string;
  private baseURL = 'https://distribution-xml.booking.com/2.9/json';
  private parser = new XMLParser();
  
  async searchHotels(params: HotelSearchParams): Promise<Hotel[]> {
    const response = await this.makeRequest('/hotels', {
      city_ids: params.cityId,
      checkin_date: params.checkinDate,
      checkout_date: params.checkoutDate,
      room_qty: params.rooms,
      guest_qty: params.guests,
      radius: params.radius || 10,
      currency_code: params.currency,
      categories_filter: params.categories?.join(','),
      min_review_score: params.minRating,
      order_by: 'popularity',
      rows: 50
    });
    
    return this.transformHotelData(response.result);
  }
  
  async getHotelDetails(hotelId: string): Promise<HotelDetails> {
    const [details, rooms, facilities] = await Promise.all([
      this.makeRequest(`/hotels/${hotelId}`),
      this.makeRequest(`/hotels/${hotelId}/rooms`),
      this.makeRequest(`/hotels/${hotelId}/facilities`)
    ]);
    
    return {
      ...this.transformHotelDetails(details),
      rooms: this.transformRoomData(rooms),
      facilities: this.transformFacilities(facilities)
    };
  }
  
  private async makeRequest(endpoint: string, params?: any) {
    const response = await axios.get(`${this.baseURL}${endpoint}`, {
      params: {
        ...params,
        auth_token: this.apiKey
      },
      timeout: 10000,
      headers: {
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip'
      }
    });
    
    return response.data;
  }
}
```

### 2. Mapping & Location Services

#### Google Maps Integration
```typescript
// src/integrations/maps/google-maps-client.ts
import { Client } from '@googlemaps/google-maps-services-js';
import polyline from '@mapbox/polyline';

export class GoogleMapsClient {
  private client: Client;
  private apiKey: string;
  
  constructor() {
    this.client = new Client();
    this.apiKey = process.env.GOOGLE_MAPS_API_KEY!;
  }
  
  async geocode(address: string): Promise<GeocodingResult> {
    const response = await this.client.geocode({
      params: {
        address,
        key: this.apiKey
      }
    });
    
    if (response.data.results.length === 0) {
      throw new Error('No results found for address');
    }
    
    const result = response.data.results[0];
    
    return {
      formattedAddress: result.formatted_address,
      latitude: result.geometry.location.lat,
      longitude: result.geometry.location.lng,
      placeId: result.place_id,
      types: result.types,
      components: this.parseAddressComponents(result.address_components)
    };
  }
  
  async getDirections(
    origin: Location,
    destination: Location,
    waypoints?: Location[],
    mode: TravelMode = 'driving'
  ): Promise<DirectionsResult> {
    const response = await this.client.directions({
      params: {
        origin: `${origin.lat},${origin.lng}`,
        destination: `${destination.lat},${destination.lng}`,
        waypoints: waypoints?.map(w => `${w.lat},${w.lng}`).join('|'),
        mode,
        alternatives: true,
        units: 'metric',
        key: this.apiKey
      }
    });
    
    return {
      routes: response.data.routes.map(route => ({
        summary: route.summary,
        distance: route.legs.reduce((acc, leg) => acc + leg.distance.value, 0),
        duration: route.legs.reduce((acc, leg) => acc + leg.duration.value, 0),
        polyline: route.overview_polyline.points,
        decodedPath: polyline.decode(route.overview_polyline.points),
        legs: route.legs.map(this.transformLeg),
        warnings: route.warnings
      }))
    };
  }
  
  async searchPlaces(
    query: string,
    location?: Location,
    radius?: number
  ): Promise<Place[]> {
    const response = await this.client.textSearch({
      params: {
        query,
        location: location ? `${location.lat},${location.lng}` : undefined,
        radius: radius || 5000,
        key: this.apiKey
      }
    });
    
    return response.data.results.map(place => ({
      placeId: place.place_id,
      name: place.name,
      address: place.formatted_address,
      location: {
        lat: place.geometry.location.lat,
        lng: place.geometry.location.lng
      },
      rating: place.rating,
      priceLevel: place.price_level,
      types: place.types,
      photos: place.photos?.map(photo => ({
        reference: photo.photo_reference,
        width: photo.width,
        height: photo.height
      }))
    }));
  }
  
  async getPlaceDetails(placeId: string): Promise<PlaceDetails> {
    const response = await this.client.placeDetails({
      params: {
        place_id: placeId,
        fields: [
          'name',
          'formatted_address',
          'geometry',
          'rating',
          'opening_hours',
          'photos',
          'reviews',
          'website',
          'formatted_phone_number',
          'price_level'
        ],
        key: this.apiKey
      }
    });
    
    return this.transformPlaceDetails(response.data.result);
  }
}
```

### 3. Weather Services

#### OpenWeather Integration
```typescript
// src/integrations/weather/openweather-client.ts
export class OpenWeatherClient {
  private apiKey: string;
  private baseURL = 'https://api.openweathermap.org/data/2.5';
  
  async getCurrentWeather(location: Location): Promise<CurrentWeather> {
    const response = await axios.get(`${this.baseURL}/weather`, {
      params: {
        lat: location.lat,
        lon: location.lng,
        appid: this.apiKey,
        units: 'metric'
      }
    });
    
    return {
      temperature: response.data.main.temp,
      feelsLike: response.data.main.feels_like,
      humidity: response.data.main.humidity,
      pressure: response.data.main.pressure,
      windSpeed: response.data.wind.speed,
      windDirection: response.data.wind.deg,
      clouds: response.data.clouds.all,
      visibility: response.data.visibility,
      description: response.data.weather[0].description,
      icon: response.data.weather[0].icon,
      sunrise: new Date(response.data.sys.sunrise * 1000),
      sunset: new Date(response.data.sys.sunset * 1000)
    };
  }
  
  async getForecast(
    location: Location,
    days: number = 5
  ): Promise<WeatherForecast[]> {
    const response = await axios.get(`${this.baseURL}/forecast`, {
      params: {
        lat: location.lat,
        lon: location.lng,
        cnt: days * 8, // 8 forecasts per day (3-hour intervals)
        appid: this.apiKey,
        units: 'metric'
      }
    });
    
    return this.groupForecastByDay(response.data.list);
  }
  
  async getHistoricalWeather(
    location: Location,
    date: Date
  ): Promise<HistoricalWeather> {
    const timestamp = Math.floor(date.getTime() / 1000);
    
    const response = await axios.get(`${this.baseURL}/onecall/timemachine`, {
      params: {
        lat: location.lat,
        lon: location.lng,
        dt: timestamp,
        appid: this.apiKey,
        units: 'metric'
      }
    });
    
    return this.transformHistoricalData(response.data);
  }
}
```

### 4. Currency Exchange

#### Currency API Integration
```typescript
// src/integrations/currency/exchange-rate-client.ts
export class ExchangeRateClient {
  private apiKey: string;
  private baseURL = 'https://v6.exchangerate-api.com/v6';
  private cache = new Map<string, CachedRate>();
  private cacheDuration = 3600000; // 1 hour
  
  async getExchangeRate(
    from: string,
    to: string
  ): Promise<ExchangeRate> {
    const cacheKey = `${from}-${to}`;
    const cached = this.cache.get(cacheKey);
    
    if (cached && Date.now() - cached.timestamp < this.cacheDuration) {
      return cached.rate;
    }
    
    const response = await axios.get(
      `${this.baseURL}/${this.apiKey}/pair/${from}/${to}`
    );
    
    const rate: ExchangeRate = {
      from,
      to,
      rate: response.data.conversion_rate,
      timestamp: new Date(response.data.time_last_update_utc)
    };
    
    this.cache.set(cacheKey, {
      rate,
      timestamp: Date.now()
    });
    
    return rate;
  }
  
  async convertCurrency(
    amount: number,
    from: string,
    to: string
  ): Promise<ConversionResult> {
    const rate = await this.getExchangeRate(from, to);
    
    return {
      originalAmount: amount,
      originalCurrency: from,
      convertedAmount: amount * rate.rate,
      convertedCurrency: to,
      exchangeRate: rate.rate,
      timestamp: rate.timestamp
    };
  }
  
  async getSupportedCurrencies(): Promise<Currency[]> {
    const response = await axios.get(
      `${this.baseURL}/${this.apiKey}/codes`
    );
    
    return response.data.supported_codes.map(([code, name]: [string, string]) => ({
      code,
      name,
      symbol: this.getCurrencySymbol(code)
    }));
  }
}
```

### 5. Translation Services

#### Google Translate Integration
```typescript
// src/integrations/translation/google-translate-client.ts
import { Translate } from '@google-cloud/translate/build/src/v2';

export class GoogleTranslateClient {
  private client: Translate;
  private cache = new LRUCache<string, TranslationResult>({
    max: 1000,
    ttl: 86400000 // 24 hours
  });
  
  constructor() {
    this.client = new Translate({
      key: process.env.GOOGLE_TRANSLATE_API_KEY
    });
  }
  
  async translateText(
    text: string,
    targetLanguage: string,
    sourceLanguage?: string
  ): Promise<TranslationResult> {
    const cacheKey = `${text}-${sourceLanguage || 'auto'}-${targetLanguage}`;
    const cached = this.cache.get(cacheKey);
    
    if (cached) {
      return cached;
    }
    
    const [translation] = await this.client.translate(text, {
      from: sourceLanguage,
      to: targetLanguage
    });
    
    const result: TranslationResult = {
      originalText: text,
      translatedText: translation,
      sourceLanguage: sourceLanguage || 'auto',
      targetLanguage,
      confidence: 1.0 // Google doesn't provide confidence scores
    };
    
    this.cache.set(cacheKey, result);
    
    return result;
  }
  
  async translateBatch(
    texts: string[],
    targetLanguage: string,
    sourceLanguage?: string
  ): Promise<TranslationResult[]> {
    const translations = await this.client.translate(texts, {
      from: sourceLanguage,
      to: targetLanguage
    });
    
    return texts.map((text, index) => ({
      originalText: text,
      translatedText: translations[index],
      sourceLanguage: sourceLanguage || 'auto',
      targetLanguage,
      confidence: 1.0
    }));
  }
  
  async detectLanguage(text: string): Promise<LanguageDetection> {
    const [detection] = await this.client.detect(text);
    
    return {
      language: detection.language,
      confidence: detection.confidence,
      isReliable: detection.confidence > 0.8
    };
  }
}
```

### 6. Social Media Integration

#### Instagram Integration
```typescript
// src/integrations/social/instagram-client.ts
export class InstagramClient {
  private accessToken: string;
  private baseURL = 'https://graph.instagram.com';
  
  async getUserMedia(
    userId: string,
    limit: number = 20
  ): Promise<InstagramMedia[]> {
    const response = await axios.get(
      `${this.baseURL}/${userId}/media`,
      {
        params: {
          fields: 'id,caption,media_type,media_url,permalink,timestamp',
          access_token: this.accessToken,
          limit
        }
      }
    );
    
    return response.data.data.map(this.transformMedia);
  }
  
  async searchLocationTags(
    latitude: number,
    longitude: number,
    distance: number = 1000
  ): Promise<LocationTag[]> {
    const response = await axios.get(
      `${this.baseURL}/locations/search`,
      {
        params: {
          lat: latitude,
          lng: longitude,
          distance,
          access_token: this.accessToken
        }
      }
    );
    
    return response.data.data;
  }
  
  async getLocationMedia(
    locationId: string,
    limit: number = 20
  ): Promise<InstagramMedia[]> {
    const response = await axios.get(
      `${this.baseURL}/${locationId}/media`,
      {
        params: {
          fields: 'id,caption,media_type,media_url,permalink,timestamp,username',
          access_token: this.accessToken,
          limit
        }
      }
    );
    
    return response.data.data.map(this.transformMedia);
  }
}
```

## Integration Patterns

### Unified API Client
```typescript
// src/integrations/unified-client.ts
export class UnifiedAPIClient {
  private clients: Map<string, APIClient> = new Map();
  private middleware: Middleware[] = [];
  
  constructor() {
    this.initializeClients();
    this.setupMiddleware();
  }
  
  private initializeClients(): void {
    this.clients.set('amadeus', new AmadeusFlightClient());
    this.clients.set('booking', new BookingComClient());
    this.clients.set('maps', new GoogleMapsClient());
    this.clients.set('weather', new OpenWeatherClient());
    this.clients.set('currency', new ExchangeRateClient());
    this.clients.set('translate', new GoogleTranslateClient());
  }
  
  private setupMiddleware(): void {
    this.middleware = [
      new RateLimitMiddleware(),
      new CacheMiddleware(),
      new RetryMiddleware(),
      new LoggingMiddleware(),
      new MetricsMiddleware()
    ];
  }
  
  async execute<T>(
    service: string,
    method: string,
    params: any
  ): Promise<T> {
    const client = this.clients.get(service);
    
    if (!client) {
      throw new Error(`Unknown service: ${service}`);
    }
    
    // Apply middleware chain
    let handler = () => client[method](params);
    
    for (const middleware of this.middleware.reverse()) {
      handler = middleware.wrap(handler, { service, method, params });
    }
    
    return handler();
  }
}
```

### Rate Limiting Strategy
```typescript
// src/integrations/middleware/rate-limiter.ts
import { RateLimiterRedis } from 'rate-limiter-flexible';

export class RateLimitMiddleware implements Middleware {
  private limiters = new Map<string, RateLimiterRedis>();
  
  constructor() {
    this.initializeLimiters();
  }
  
  private initializeLimiters(): void {
    // Configure per-API rate limits
    const configs = {
      amadeus: { points: 100, duration: 1 },
      booking: { points: 50, duration: 1 },
      maps: { points: 1000, duration: 86400 },
      weather: { points: 60, duration: 60 },
      translate: { points: 500, duration: 60 }
    };
    
    for (const [service, config] of Object.entries(configs)) {
      this.limiters.set(service, new RateLimiterRedis({
        storeClient: redisClient,
        keyPrefix: `rate:${service}`,
        ...config
      }));
    }
  }
  
  wrap(handler: Function, context: Context): Function {
    return async (...args: any[]) => {
      const limiter = this.limiters.get(context.service);
      
      if (limiter) {
        await limiter.consume(context.params.userId || 'global');
      }
      
      return handler(...args);
    };
  }
}
```

### Caching Strategy
```typescript
// src/integrations/middleware/cache.ts
export class CacheMiddleware implements Middleware {
  private cache = new Redis();
  private ttls = {
    'flight-search': 3600,
    'hotel-search': 3600,
    'weather-current': 600,
    'weather-forecast': 3600,
    'exchange-rate': 3600,
    'translation': 86400
  };
  
  wrap(handler: Function, context: Context): Function {
    return async (...args: any[]) => {
      const cacheKey = this.generateCacheKey(context);
      const ttl = this.ttls[`${context.service}-${context.method}`] || 300;
      
      // Check cache
      const cached = await this.cache.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
      
      // Execute handler
      const result = await handler(...args);
      
      // Cache result
      await this.cache.setex(
        cacheKey,
        ttl,
        JSON.stringify(result)
      );
      
      return result;
    };
  }
  
  private generateCacheKey(context: Context): string {
    const params = JSON.stringify(context.params);
    const hash = crypto
      .createHash('md5')
      .update(params)
      .digest('hex');
    
    return `api:${context.service}:${context.method}:${hash}`;
  }
}
```

### Error Handling
```typescript
// src/integrations/error-handler.ts
export class APIErrorHandler {
  static handle(error: any, service: string): never {
    // Log error
    logger.error('API Error', {
      service,
      error: error.message,
      stack: error.stack,
      response: error.response?.data
    });
    
    // Map to application error
    if (error.response) {
      const status = error.response.status;
      
      switch (status) {
        case 401:
          throw new UnauthorizedError(`${service} authentication failed`);
        case 403:
          throw new ForbiddenError(`${service} access denied`);
        case 404:
          throw new NotFoundError(`${service} resource not found`);
        case 429:
          throw new RateLimitError(`${service} rate limit exceeded`);
        case 500:
        case 502:
        case 503:
          throw new ServiceUnavailableError(`${service} temporarily unavailable`);
        default:
          throw new ExternalAPIError(`${service} error: ${error.message}`);
      }
    }
    
    // Network errors
    if (error.code === 'ECONNREFUSED') {
      throw new ServiceUnavailableError(`${service} connection refused`);
    }
    
    if (error.code === 'ETIMEDOUT') {
      throw new TimeoutError(`${service} request timeout`);
    }
    
    // Default error
    throw new ExternalAPIError(`${service} error: ${error.message}`);
  }
}
```

## Webhook Handling

### Webhook Server
```typescript
// src/integrations/webhooks/webhook-server.ts
import { Hono } from 'hono';
import { verifyWebhookSignature } from './verify';

export class WebhookServer {
  private app = new Hono();
  private handlers = new Map<string, WebhookHandler>();
  
  constructor() {
    this.setupRoutes();
    this.registerHandlers();
  }
  
  private setupRoutes(): void {
    // Stripe webhooks
    this.app.post('/webhooks/stripe', async (c) => {
      const signature = c.req.header('stripe-signature');
      const body = await c.req.text();
      
      if (!verifyWebhookSignature(body, signature, 'stripe')) {
        return c.json({ error: 'Invalid signature' }, 401);
      }
      
      const event = JSON.parse(body);
      const handler = this.handlers.get(`stripe.${event.type}`);
      
      if (handler) {
        await handler.handle(event);
      }
      
      return c.json({ received: true });
    });
    
    // Booking.com webhooks
    this.app.post('/webhooks/booking', async (c) => {
      const body = await c.req.json();
      const handler = this.handlers.get(`booking.${body.event_type}`);
      
      if (handler) {
        await handler.handle(body);
      }
      
      return c.json({ status: 'ok' });
    });
  }
  
  private registerHandlers(): void {
    // Stripe handlers
    this.handlers.set('stripe.payment_intent.succeeded', 
      new PaymentSuccessHandler());
    this.handlers.set('stripe.payment_intent.failed', 
      new PaymentFailureHandler());
    
    // Booking handlers
    this.handlers.set('booking.reservation.confirmed', 
      new ReservationConfirmedHandler());
    this.handlers.set('booking.reservation.cancelled', 
      new ReservationCancelledHandler());
  }
}
```

## API Aggregation

### Multi-Source Aggregator
```typescript
// src/integrations/aggregation/multi-source-aggregator.ts
export class MultiSourceAggregator {
  async searchFlightsMultiSource(
    params: FlightSearchParams
  ): Promise<AggregatedFlightResults> {
    // Query multiple sources in parallel
    const [amadeus, skyscanner, kiwi] = await Promise.allSettled([
      this.amadeusClient.searchFlights(params),
      this.skyscannerClient.searchFlights(params),
      this.kiwiClient.searchFlights(params)
    ]);
    
    // Combine results
    const allFlights = [
      ...(amadeus.status === 'fulfilled' ? amadeus.value : []),
      ...(skyscanner.status === 'fulfilled' ? skyscanner.value : []),
      ...(kiwi.status === 'fulfilled' ? kiwi.value : [])
    ];
    
    // Deduplicate and rank
    const deduplicated = this.deduplicateFlights(allFlights);
    const ranked = this.rankFlights(deduplicated, params);
    
    return {
      flights: ranked,
      sources: {
        amadeus: amadeus.status,
        skyscanner: skyscanner.status,
        kiwi: kiwi.status
      },
      totalResults: ranked.length,
      searchParams: params
    };
  }
  
  private deduplicateFlights(flights: Flight[]): Flight[] {
    const seen = new Set<string>();
    const unique: Flight[] = [];
    
    for (const flight of flights) {
      const key = this.generateFlightKey(flight);
      
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(flight);
      }
    }
    
    return unique;
  }
  
  private rankFlights(
    flights: Flight[],
    params: FlightSearchParams
  ): Flight[] {
    return flights.sort((a, b) => {
      // Price weight: 40%
      const priceScore = (b.price - a.price) * 0.4;
      
      // Duration weight: 30%
      const durationScore = (b.duration - a.duration) * 0.3;
      
      // Stops weight: 20%
      const stopsScore = (b.stops - a.stops) * 0.2;
      
      // Rating weight: 10%
      const ratingScore = (a.airlineRating - b.airlineRating) * 0.1;
      
      return priceScore + durationScore + stopsScore + ratingScore;
    });
  }
}
```

## Monitoring & Analytics

### API Metrics
```typescript
// src/integrations/monitoring/api-metrics.ts
import { StatsD } from 'node-statsd';
import { Counter, Histogram, register } from 'prom-client';

export class APIMetrics {
  private statsd = new StatsD();
  
  private apiCallCounter = new Counter({
    name: 'api_calls_total',
    help: 'Total number of API calls',
    labelNames: ['service', 'method', 'status']
  });
  
  private apiLatencyHistogram = new Histogram({
    name: 'api_call_duration_seconds',
    help: 'API call duration in seconds',
    labelNames: ['service', 'method'],
    buckets: [0.1, 0.5, 1, 2, 5, 10]
  });
  
  async trackAPICall(
    service: string,
    method: string,
    duration: number,
    status: 'success' | 'failure'
  ): Promise<void> {
    // Prometheus metrics
    this.apiCallCounter.inc({
      service,
      method,
      status
    });
    
    this.apiLatencyHistogram.observe(
      { service, method },
      duration / 1000
    );
    
    // StatsD metrics
    this.statsd.increment(`api.${service}.${method}.${status}`);
    this.statsd.timing(`api.${service}.${method}.duration`, duration);
    
    // Log to analytics
    await analytics.track({
      event: 'API Call',
      properties: {
        service,
        method,
        duration,
        status,
        timestamp: new Date()
      }
    });
  }
  
  async trackAPIError(
    service: string,
    method: string,
    error: Error
  ): Promise<void> {
    // Track error metrics
    this.apiCallCounter.inc({
      service,
      method,
      status: 'error'
    });
    
    // Log to error tracking
    await errorTracker.captureException(error, {
      tags: {
        service,
        method,
        type: 'api_error'
      }
    });
  }
}
```

## Security

### API Key Management
```typescript
// src/integrations/security/api-key-manager.ts
import { SecretManagerServiceClient } from '@google-cloud/secret-manager';

export class APIKeyManager {
  private secretManager = new SecretManagerServiceClient();
  private cache = new Map<string, APIKey>();
  
  async getAPIKey(service: string): Promise<string> {
    // Check cache
    const cached = this.cache.get(service);
    
    if (cached && !this.isExpired(cached)) {
      return cached.value;
    }
    
    // Fetch from Secret Manager
    const [secret] = await this.secretManager.accessSecretVersion({
      name: `projects/${PROJECT_ID}/secrets/${service}-api-key/versions/latest`
    });
    
    const apiKey = secret.payload?.data?.toString() || '';
    
    // Cache with expiration
    this.cache.set(service, {
      value: apiKey,
      expiresAt: Date.now() + 3600000 // 1 hour
    });
    
    return apiKey;
  }
  
  async rotateAPIKey(service: string): Promise<void> {
    // Generate new key with provider
    const newKey = await this.generateNewKey(service);
    
    // Store in Secret Manager
    await this.secretManager.addSecretVersion({
      parent: `projects/${PROJECT_ID}/secrets/${service}-api-key`,
      payload: {
        data: Buffer.from(newKey)
      }
    });
    
    // Clear cache
    this.cache.delete(service);
    
    // Notify monitoring
    await this.notifyKeyRotation(service);
  }
}
```

## Testing

### Mock Servers
```typescript
// src/integrations/testing/mock-server.ts
import { rest } from 'msw';
import { setupServer } from 'msw/node';

export const mockAPIServer = setupServer(
  // Amadeus mock
  rest.get('https://api.amadeus.com/v2/shopping/flight-offers', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json(mockFlightData)
    );
  }),
  
  // Google Maps mock
  rest.get('https://maps.googleapis.com/maps/api/geocode/json', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json(mockGeocodeData)
    );
  }),
  
  // Weather mock
  rest.get('https://api.openweathermap.org/data/2.5/weather', (req, res, ctx) => {
    return res(
      ctx.status(200),
      ctx.json(mockWeatherData)
    );
  })
);

// Test helper
export function setupAPITests(): void {
  beforeAll(() => mockAPIServer.listen());
  afterEach(() => mockAPIServer.resetHandlers());
  afterAll(() => mockAPIServer.close());
}
```

## Performance Optimization

### Connection Pooling
```typescript
// src/integrations/optimization/connection-pool.ts
import { Agent } from 'https';

export class ConnectionPoolManager {
  private pools = new Map<string, Agent>();
  
  getPool(service: string): Agent {
    if (!this.pools.has(service)) {
      this.pools.set(service, new Agent({
        keepAlive: true,
        keepAliveMsecs: 1000,
        maxSockets: 10,
        maxFreeSockets: 5,
        timeout: 30000
      }));
    }
    
    return this.pools.get(service)!;
  }
}
```

## Next Steps

### Phase 1: Core Integrations (Month 1)
- Flight booking APIs (Amadeus, Skyscanner)
- Hotel booking APIs (Booking.com, Hotels.com)
- Google Maps integration
- Currency exchange API

### Phase 2: Enhanced Features (Month 2)
- Weather services integration
- Translation services
- Social media integration
- Payment gateway webhooks

### Phase 3: Optimization (Month 3)
- Multi-source aggregation
- Advanced caching strategies
- Rate limiting optimization
- Performance monitoring

### Phase 4: Advanced (Ongoing)
- New API integrations
- Webhook expansion
- Analytics enhancement
- Cost optimization