'use client'
import Link from 'next/link'

// Recipes shared from the iPhone or Chrome that still need a review before they are in the library
export default function ReviewBanner({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <Link href="/import/batch" className="review-banner">
      <span className="review-banner-n">{count.toLocaleString('en-US')}</span>
      <span className="review-banner-text">
        <span className="review-banner-title">{count === 1 ? 'Recipe' : 'Recipes'} to Review</span>
        <span className="review-banner-sub">Shared, but not saved yet</span>
      </span>
      <span className="review-banner-go">Review</span>
    </Link>
  )
}
