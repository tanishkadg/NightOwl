import { useEffect } from 'react';

export interface FaqEntry {
  question: string;
  answer: string;
}

export function usePageSeo(options: {
  title: string;
  description: string;
  faqs?: FaqEntry[];
}) {
  useEffect(() => {
    document.title = options.title;

    const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', 'name', 'description', options.description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', options.title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', options.description);

    const canonicalHref = window.location.origin + window.location.pathname;
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalHref;

    // JSON-LD FAQ / WebApplication schema
    const scriptId = 'nightowl-jsonld';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }

    const graph: unknown[] = [
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'NightOwl',
        url: canonicalHref,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'All',
        description: options.description,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
      },
    ];

    if (options.faqs && options.faqs.length > 0) {
      graph.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: options.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      });
    }

    script.textContent = JSON.stringify(graph);
  }, [options.title, options.description, options.faqs]);
}
