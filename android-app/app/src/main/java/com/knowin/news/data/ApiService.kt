package com.knowin.news.data

import com.knowin.news.BuildConfig
import com.google.gson.Gson
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query
import java.io.IOException
import java.util.concurrent.TimeUnit

interface BrieflyApi {
    @GET("api/news")
    suspend fun news(
        @Query("category") category: String = "all",
        @Query("limit") limit: Int = 100,
        @Query("offset") offset: Int = 0,
        @Query("lang") lang: String = "en",
        @Query("interests") interests: String? = null,
    ): ArticlesResponse

    @GET("api/article/{id}")
    suspend fun article(@Path("id") id: String): ArticleResponse

    @GET("api/categories")
    suspend fun categories(): CategoriesResponse

    @GET("api/comments")
    suspend fun comments(@Query("articleId") articleId: String): CommentsResponse

    @POST("api/comments")
    suspend fun postComment(@Body body: CommentRequest): CommentPostResponse

    @GET("api/regions")
    suspend fun regions(): RegionsResponse

    @GET("api/geo/reverse")
    suspend fun reverseGeo(@Query("lat") lat: Double, @Query("lon") lon: Double): RegionMatch

    @GET("api/regional")
    suspend fun regional(@Query("state") state: String, @Query("city") city: String): RegionalResponse

    @GET("api/search")
    suspend fun search(
        @Query("q") query: String,
        @Query("lang") lang: String = "en",
    ): SearchResponse

    @POST("api/refresh")
    suspend fun refresh(@Query("lang") lang: String = "en"): RefreshResponse

    @POST("api/track")
    suspend fun track(@Body body: TrackRequest): TrackResult

    @GET("api/opinions")
    suspend fun opinions(@Query("lang") lang: String = "en"): OpinionsOverview

    @POST("api/opinions/submit")
    suspend fun submitOpinion(@Body body: SubmitOpinionRequest): SubmitOpinionResponse

    @POST("api/opinions/payout")
    suspend fun requestPayout(@Body body: PayoutRequest): PayoutResponse

    @GET("api/opinions/community")
    suspend fun communityOpinions(@Query("limit") limit: Int = 30): CommunityOpinionsResponse

    @POST("api/opinions/{id}/like")
    suspend fun likeOpinion(@Path("id") id: String, @Body body: CommunityLikeRequest): CommunityActionResponse

    @POST("api/opinions/{id}/reply")
    suspend fun replyOpinion(@Path("id") id: String, @Body body: CommunityReplyRequest): CommunityActionResponse

    @GET("api/notifications")
    suspend fun notifications(@Query("limit") limit: Int = 50): NotificationsResponse

    @POST("api/notifications/{id}/read")
    suspend fun markNotificationRead(@Path("id") id: String): NotifReadResponse

    @POST("api/notifications/read-all")
    suspend fun markAllNotificationsRead(): NotifUnreadResponse
}

object ApiFactory {
    private val gson = Gson()

    val api: BrieflyApi by lazy {
        val logging = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) {
                HttpLoggingInterceptor.Level.BASIC
            } else {
                HttpLoggingInterceptor.Level.NONE
            }
        }
        val client = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .addInterceptor(logging)
            .build()

        Retrofit.Builder()
            .baseUrl(BuildConfig.BASE_URL)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create(gson))
            .build()
            .create(BrieflyApi::class.java)
    }
}

private val errorGson = Gson()

/** Turn Retrofit/IO failures into a readable message (uses the server's error text when present). */
fun friendlyError(e: Throwable): String = when (e) {
    is HttpException -> {
        val body = runCatching { e.response()?.errorBody()?.string() }.getOrNull()
        val parsed = body?.let { runCatching { errorGson.fromJson(it, ApiErrorBody::class.java) }.getOrNull() }
        parsed?.error ?: "Server error (HTTP ${e.code()})"
    }
    is IOException -> "Network error — is the Knowin server running? (${BuildConfig.BASE_URL})"
    else -> e.message ?: "Something went wrong"
}
