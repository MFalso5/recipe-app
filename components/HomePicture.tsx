'use client'
import { useState } from 'react'

// Shows the first picture that loads. With none, a colored tile with the letter or cookbook name.
const TILE_COLORS = ['#23405F', '#8C2F2B', '#2F5A45', '#6B3F63', '#8A4F16', '#3F4A73']
export default function HomePicture({ images, name, label, small }: { images: (string | null | undefined)[], name: string, label: string, small?: boolean }) {
  const [broken, setBroken] = useState<string[]>([])
  const src = images.find(u => u && !broken.includes(u))
  const pic = small ? 'row-pic' : 'home-tile-pic'
  if (src) return <img className={pic} src={src} alt="" loading="lazy" onError={() => setBroken(b => [...b, src])} />
  const color = TILE_COLORS[Array.from(name).reduce((n, ch) => n + ch.charCodeAt(0), 0) % TILE_COLORS.length]
  return <span className={pic + ' home-tile-blank'} aria-hidden="true" style={{ background: color, fontSize: small ? 20 : label.length > 1 ? 18 : 52 }}>{label}</span>
}
