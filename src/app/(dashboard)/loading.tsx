export default function DashboardLoading() {
  return (
    <div className="container pb-20">
      {/* Quick Stats Skeleton */}
      <div className="mb-8 grid grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[100px] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]"
          />
        ))}
      </div>

      {/* Projects Section Skeleton */}
      <div className="mb-8">
        <div className="skeleton mb-6 h-[30px] w-[120px] rounded-lg" />
        <div className="flex flex-col gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-[80px] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]"
            />
          ))}
        </div>
      </div>

      {/* Recent Entries Skeleton */}
      <div>
        <div className="skeleton mb-6 h-[30px] w-[150px] rounded-lg" />
        <div className="flex flex-col gap-4 opacity-70">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[120px] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]"
            />
          ))}
        </div>
      </div>
    </div>
  )
}
