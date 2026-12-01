import '@fontsource-variable/inter'
import './manual.css'
import { Marked } from 'marked'
import source from '../../../../docs/manual-usuario.md?raw'

/**
 * The user manual (docs/manual-usuario.md) rendered for its own window. The Markdown and its
 * screenshots are bundled with the app, so it works offline.
 */
const images = import.meta.glob<string>('../../../../docs/images/*.png', {
  eager: true,
  query: '?url',
  import: 'default'
})
const imageUrl = (href: string): string => {
  const name = href.split('/').pop() ?? ''
  const match = Object.entries(images).find(([path]) => path.endsWith(`/${name}`))
  return match ? match[1] : href
}

const marked = new Marked({
  gfm: true,
  renderer: {
    image({ href, text }) {
      return `<figure><img src="${imageUrl(href)}" alt="${escapeHtml(text)}" /><figcaption>${escapeHtml(text)}</figcaption></figure>`
    },
    // Task-list checkboxes are a checklist to read here, not a form.
    checkbox({ checked }) {
      return `<span class="check" aria-hidden="true">${checked ? '☑' : '☐'}</span> `
    }
  }
})

const root = document.getElementById('manual')!
root.innerHTML = marked.parse(source) as string

// Links to the web open in the default browser (the main process handles window.open).
for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')) {
  link.target = '_blank'
  link.rel = 'noreferrer'
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!
  )
}
