package com.knowin.news.data

// ---- News -------------------------------------------------------------------

data class SourceStatus(
    val ok: Boolean = false,
    val count: Int? = null,
    val error: String? = null,
)

data class Article(
    val id: String = "",
    val lang: String = "en",
    val title: String = "",
    val short: String = "",
    val body: String? = null,
    val source: String = "",
    val sourceId: String? = null,
    val sourceHome: String? = null,
    val category: String = "World",
    val url: String = "",
    val image: String? = null,
    val date: String? = null,
    val words: Int = 0,
    val tags: List<String>? = null,
)

data class ArticlesResponse(
    val generatedAt: String? = null,
    val sourceStatus: Map<String, SourceStatus>? = null,
    val total: Int = 0,
    val limit: Int = 0,
    val offset: Int = 0,
    val articles: List<Article> = emptyList(),
)

data class ArticleResponse(val article: Article? = null)

data class CategoryItem(
    val id: String = "",
    val name: String = "",
    val count: Int = 0,
)

data class CategoriesResponse(
    val categories: List<CategoryItem> = emptyList(),
    val generatedAt: String? = null,
)

data class SearchResponse(
    val query: String = "",
    val count: Int = 0,
    val articles: List<Article> = emptyList(),
)

data class RefreshResponse(
    val ok: Boolean = false,
    val articles: Int = 0,
    val generatedAt: String? = null,
    val sourceStatus: Map<String, SourceStatus>? = null,
    val errors: List<String>? = null,
)

// ---- Paid opinions ------------------------------------------------------------

data class Wallet(
    val name: String = "Guest Reader",
    val availablePoints: Int = 0,
    val availableInr: Double = 0.0,
    val pendingPoints: Int = 0,
    val pendingInr: Double = 0.0,
    val totalEarnedPoints: Int = 0,
    val totalEarnedInr: Double = 0.0,
    val withdrawnPoints: Int = 0,
    val withdrawnInr: Double = 0.0,
    val pointsPerRupee: Int = 10,
    val minPayoutPoints: Int = 500,
    val minPayoutInr: Double = 50.0,
    val maxWalletPoints: Int = 4860,
    val maxWalletInr: Double = 486.0,
)

data class Prompt(
    val id: String = "",
    val articleId: String = "",
    val title: String = "",
    val short: String = "",
    val url: String = "",
    val image: String? = null,
    val category: String = "World",
    val source: String = "",
    val lang: String = "en",
    val question: String = "",
    val rewardPoints: Int = 0,
    val totalSpots: Int = 0,
    val claimedSpots: Int = 0,
    val status: String = "active",
    val createdAt: String? = null,
    val expiresAt: String? = null,
    val spotsLeft: Int = 0,
    val progressPct: Int = 0,
    val rewardInr: Double = 0.0,
    val submitted: Boolean = false,
    val mySubmissionStatus: String? = null,
    val isFull: Boolean = false,
    val isExpired: Boolean = false,
)

data class Quality(
    val score: Int = 0,
    val wordCount: Int = 0,
    val sentenceCount: Int = 0,
    val uniqueRatio: Double = 0.0,
)

data class Submission(
    val id: String = "",
    val promptId: String = "",
    val articleId: String = "",
    val articleTitle: String = "",
    val category: String = "",
    val text: String = "",
    val words: Int = 0,
    val chars: Int = 0,
    val qualityScore: Int = 0,
    val quality: Quality? = null,
    val status: String = "pending",
    val rewardPoints: Int = 0,
    val rewardEarned: Int = 0,
    val rewardInr: Double = 0.0,
    val earnedInr: Double = 0.0,
    val reviewNote: String? = null,
    val createdAt: String? = null,
    val reviewedAt: String? = null,
)

data class Payout(
    val id: String = "",
    val amountPoints: Int = 0,
    val amountInr: Double = 0.0,
    val method: String = "upi",
    val destination: String = "",
    val status: String = "processing",
    val eta: String? = null,
    val createdAt: String? = null,
)

// ---- Community reactions on opinions ------------------------------------------

data class CommunityReply(
    val id: String = "",
    val viewer: String = "",
    val text: String = "",
    val createdAt: String? = null,
)

data class CommunityOpinion(
    val id: String = "",
    val promptId: String = "",
    val articleId: String = "",
    val articleTitle: String = "",
    val category: String = "",
    val text: String = "",
    val words: Int = 0,
    val status: String = "pending",
    val rewardPoints: Int = 0,
    val rewardEarned: Int = 0,
    val rewardInr: Double = 0.0,
    val earnedInr: Double = 0.0,
    val createdAt: String? = null,
    val reviewNote: String? = null,
    val likes: Int = 0,
    val replies: Int = 0,
    val replyReaders: Int = 0,
    val likesNeeded: Int = 0,
    val repliesNeeded: Int = 0,
    val recentReplies: List<CommunityReply> = emptyList(),
)

data class CommunityRules(
    val likesToApprove: Int = 5,
    val repliesToApprove: Int = 2,
    val maxReplyChars: Int = 300,
    val maxWalletPoints: Int = 4860,
    val maxWalletInr: Double = 486.0,
)

data class CommunityOpinionsResponse(
    val opinions: List<CommunityOpinion> = emptyList(),
    val rules: CommunityRules = CommunityRules(),
)

data class CommunityActionResponse(
    val id: String = "",
    val liked: Boolean = false,
    val status: String = "pending",
    val rewardEarned: Int = 0,
    val likes: Int = 0,
    val replies: Int = 0,
    val replyReaders: Int = 0,
    val likesNeeded: Int = 0,
    val repliesNeeded: Int = 0,
)

data class EarnStats(
    val approvedCount: Int = 0,
    val pendingCount: Int = 0,
    val rejectedCount: Int = 0,
    val todayCount: Int = 0,
    val dailyLimit: Int = 10,
    val dailyRemaining: Int = 10,
)

data class EarnRules(
    val minWords: Int = 15,
    val minChars: Int = 80,
    val maxChars: Int = 1500,
    val pointsPerRupee: Int = 10,
    val minPayoutPoints: Int = 500,
    val maxWalletPoints: Int = 4860,
    val communityLikesToApprove: Int = 5,
    val communityRepliesToApprove: Int = 2,
)

data class LeaderEntry(
    val name: String = "",
    val totalEarnedPoints: Int = 0,
    val totalEarnedInr: Double = 0.0,
    val opinions: Int = 0,
    val isYou: Boolean = false,
    val rank: Int = 0,
)

data class MeResponse(
    val wallet: Wallet = Wallet(),
    val submissions: List<Submission> = emptyList(),
    val payouts: List<Payout> = emptyList(),
    val stats: EarnStats = EarnStats(),
    val rules: EarnRules = EarnRules(),
)

data class OpinionsOverview(
    val prompts: List<Prompt> = emptyList(),
    val wallet: Wallet = Wallet(),
    val submissions: List<Submission> = emptyList(),
    val payouts: List<Payout> = emptyList(),
    val stats: EarnStats = EarnStats(),
    val rules: EarnRules = EarnRules(),
    val leaderboard: List<LeaderEntry> = emptyList(),
)

data class SubmitOpinionResponse(
    val submission: Submission = Submission(),
    val me: MeResponse = MeResponse(),
    val prompts: List<Prompt> = emptyList(),
)

data class ReviewResponse(
    val submission: Submission = Submission(),
    val me: MeResponse = MeResponse(),
    val prompts: List<Prompt> = emptyList(),
)

data class PayoutResponse(
    val payout: Payout = Payout(),
    val me: MeResponse = MeResponse(),
)

// ---- Requests -----------------------------------------------------------------

data class TrackRequest(val articleId: String, val type: String, val viewer: String)
data class TrackResult(val credited: Boolean = false, val points: Int = 0)

// ---- reader comments -----------------------------------------------------------

data class Comment(
    val id: String = "",
    val articleId: String = "",
    val name: String = "",
    val text: String = "",
    val createdAt: String? = null,
)
data class CommentsResponse(val articleId: String = "", val count: Int = 0, val comments: List<Comment> = emptyList())
data class CommentRequest(val articleId: String, val text: String, val name: String = "")
data class CommentPostResponse(val comment: Comment? = null, val count: Int = 0)

// ---- regional news -------------------------------------------------------------

data class RegionEntry(val name: String = "", val cities: List<String> = emptyList())
data class RegionsResponse(val regions: List<RegionEntry> = emptyList())
data class RegionMatch(val state: String = "", val city: String = "", val distanceKm: Double = 0.0)
data class RegionalResponse(
    val state: String = "",
    val city: String = "",
    val generatedAt: String? = null,
    val cityArticles: List<Article> = emptyList(),
    val stateArticles: List<Article> = emptyList(),
)

data class SubmitOpinionRequest(val promptId: String, val text: String, val lang: String = "en")
data class PayoutRequest(val amountPoints: Int, val method: String, val destination: String)
data class CommunityLikeRequest(val viewer: String)
data class CommunityReplyRequest(val viewer: String, val text: String)

data class ApiErrorBody(val error: String? = null)

// ---- Notifications --------------------------------------------------------------

data class AppNotification(
    val id: String = "",
    val type: String = "news",
    val title: String = "",
    val body: String = "",
    val url: String? = null,
    val articleId: String? = null,
    val read: Boolean = false,
    val createdAt: String? = null,
)

data class NotificationsResponse(
    val notifications: List<AppNotification> = emptyList(),
    val unreadCount: Int = 0,
)

data class NotifReadResponse(
    val notification: AppNotification = AppNotification(),
    val unreadCount: Int = 0,
)

data class NotifUnreadResponse(
    val unreadCount: Int = 0,
)
