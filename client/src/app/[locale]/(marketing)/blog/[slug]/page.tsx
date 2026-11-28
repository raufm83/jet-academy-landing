import { autolinkGlossary } from "@/utils/api/glossary-links";
import PostHero from "@/components/views/landing/post/hero";
import RelatedPosts from "@/components/views/landing/post/related";
import PostAuthorCard from "@/components/views/landing/post/author-card";
import { Locale } from "@/i18n/request";
import { PostType } from "@/types/enums";
import { getPostDetails, getPostsByType, getAllPosts } from "@/utils/api/post";
import type { Post } from "@/types/post";
import { formatDate, formatTime } from "@/utils/formatters/formatDate";
import { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { permanentRedirect } from "next/navigation";
import { truncateTitle, htmlToDescription } from "@/utils/seo";
import { getPostImageUrl, getPostImageSrc, getLocalizedPostTags } from "@/utils/helpers/post";
import { blogSingleGraph, SITE } from "@/data/site-schema";
import JsonLd from "@/components/seo/json-ld";
import ContactFormForBlog from "@/components/views/landing/contact-us/contact-form-for-blog";
import BreadcrumbContextWrapper from "@/hooks/BreadcrumbContextWrapper";
import Breadcrumbs from "@/components/views/landing/bread-crumbs/bread-crumbs";
import { MdCalendarMonth, MdAccessTime } from "react-icons/md";

interface ISinglePostPageProps {
  params: {
    slug: string;
    locale: string;
  };
}

export async function generateStaticParams() {
  try {
    const { items } = await getAllPosts({
      page: 1,
      limit: 1000,
      postType: PostType.BLOG,
    });
    const locales: Locale[] = ["az", "en"];

    return locales.flatMap((locale) =>
      items
        .filter((item) => item.slug && item.slug[locale])
        .map((item) => ({
          locale,
          slug: item.slug[locale]!,
        }))
    );
  } catch (error) {
    console.error("Error generating static paths for posts:", error);
    return [];
  }
}

export default async function SinglePostPage({ params }: ISinglePostPageProps) {
  setRequestLocale(params.locale);
  const locale = params.locale as Locale;
  try {
    const [data, t] = await Promise.all([
      getPostDetails(params.slug),
      getTranslations("singlePostPage"),
    ]);

    if (!data || !data.title[locale] || !data.content[locale]) {
      console.warn(
        `Post data missing for slug: ${params.slug}, locale: ${locale}`
      );
      permanentRedirect(`/${locale}/blog`);
    }

    let relatedPosts: Post[] = [];
    try {
      const { items } = await getPostsByType(PostType.BLOG, 1, 20);
      const currentId = data.id;
      relatedPosts = (items ?? []).filter((p) => p.id !== currentId).slice(0, 6);
    } catch {
      relatedPosts = [];
    }

    const getPostTypeName = (type: PostType) => {
      switch (type) {
        case PostType.BLOG:
          return "blog";
        case PostType.NEWS:
          return "news";
        case PostType.EVENT:
          return "event";
        case PostType.OFFERS:
          return "offers";
        default:
          return type;
      }
    };

    const baseUrl = SITE.baseUrl;
    const base = locale === "az" ? baseUrl : `${baseUrl}/${locale}`;
    const postTitle = data.title[locale] || "";
    const postDescription = htmlToDescription(data.content[locale] || "");
    const postImageUrl = getPostImageSrc(data.imageUrl, locale);
    const schema = blogSingleGraph({
      headline: postTitle,
      description: postDescription,
      url: `${base}/blog/${params.slug}`,
      locale,
      breadcrumbItems: [
        { name: locale === "az" ? "Ana Səhifə" : "Home", url: base },
        { name: locale === "az" ? "Bloq" : "Blog", url: `${base}/blog` },
        { name: postTitle, url: `${base}/blog/${params.slug}` },
      ],
      imageUrl: postImageUrl,
      datePublished: data.createdAt,
      dateModified: data.updatedAt || data.createdAt,
      author: data.author?.name ? { name: data.author.name } : null,
      keywords: getLocalizedPostTags(data.tags, locale),
    });

    const linkedContent = await autolinkGlossary(
      data.content[locale] || "",
      locale as "az" | "en"
    );

    return (
      <BreadcrumbContextWrapper
        title={data.title[locale]}
        postType={data.postType}
      >
        <JsonLd data={schema} />
        <div className="container pt-4">
          <Breadcrumbs dynamicTitle={data.title[locale]} />
        </div>
        <div className="min-h-screen ">
          <div className="relative container">
            <div className="flex flex-col lg:flex-row gap-8 py-20">
              <div className="w-full flex flex-col gap-8 lg:w-2/3">
                <PostHero
                  locale={locale}
                  title={data.title[locale]}
                  type={t(
                    `postType.${getPostTypeName(data.postType).toLowerCase()}`
                  )}
                  postType={data.postType}
                  eventDate={formatDate(data.eventDate || data.createdAt)}
                  eventTime={formatTime(data.eventDate || data.createdAt)}
                  dateIcon={<MdCalendarMonth className="text-xl" />}
                  timeIcon={<MdAccessTime className="text-xl" />}
                  content={linkedContent}
                  tags={data.tags || []}
                  imageUrl={data.imageUrl}
                  imageAlt={data.imageAlt?.[locale] || data.imageAlt?.az || data.title[locale]}
                  eventDateText={t("eventDateLabel")}
                  eventTimeText={t("eventTimeLabel")}
                  tagsText={t("tagsLabel")}
                />

                {/* Author card: only when post is blog AND author role is AUTHOR (not admin/staff etc.) */}
                {data.postType === PostType.BLOG && data.author?.role === "AUTHOR" && (
                  <PostAuthorCard
                    author={data.author}
                    authorLabel={locale === "az" ? "Bloq müəllifi" : "Blog author"}
                    locale={locale}
                  />
                )}

                <RelatedPosts
                  title={t("relatedPosts")}
                  locale={locale}
                  currentPostId={data.id}
                  postType={data.postType}
                  initialRelatedPosts={relatedPosts}
                />
              </div>

              <div className="w-full lg:w-1/3 lg:sticky lg:top-7 h-fit">
                <ContactFormForBlog />
              </div>
            </div>
          </div>
        </div>
      </BreadcrumbContextWrapper>
    );
  } catch (error: any) {
    if (error?.digest?.startsWith("NEXT_REDIRECT")) throw error;
    console.error("Error in SinglePostPage:", error);
    permanentRedirect(`/${locale}/blog`);
  }
}

export async function generateMetadata({
  params,
}: ISinglePostPageProps): Promise<Metadata> {
  setRequestLocale(params.locale);
  try {
    const data = await getPostDetails(params.slug);
    const locale = params.locale as Locale;
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://jetacademy.az").replace(/\/$/, "");

    if (!data || !data.title[locale] || !data.content[locale]) {
      console.warn(
        `Metadata: Post data missing for slug: ${params.slug}, locale: ${locale}`
      );
      return {
        title: "Not Found",
        description: "The requested post was not found",
        robots: {
          index: false,
        },
      };
    }

    const contentText = htmlToDescription(data.content[locale] || "");

    const postTypeUrl = "blog";

    const azCanonical = `${baseUrl}/az/${postTypeUrl}/${encodeURIComponent(data.slug?.az || params.slug)}`;
    const enCanonical = `${baseUrl}/en/${postTypeUrl}/${encodeURIComponent(data.slug?.en || params.slug)}`;
    const canonicalUrl = locale === "en" ? enCanonical : azCanonical;

    const truncatedTitle = truncateTitle(data.title[locale]);
    const truncatedDesc = contentText;
    const metaImagePath = getPostImageUrl(data.imageUrl, locale);
    const metaImageUrl = metaImagePath
      ? `${process.env.NEXT_PUBLIC_CDN_URL}/${metaImagePath}`
      : undefined;

    return {
      title: truncatedTitle,
      description: truncatedDesc,
      alternates: {
        canonical: canonicalUrl,
        languages: {
          az: data.slug?.az ? azCanonical : undefined,
          en: data.slug?.en ? enCanonical : undefined,
          "x-default": data.slug?.az ? azCanonical : undefined,
        },
      },
      openGraph: {
        title: truncatedTitle,
        description: truncatedDesc,
        url: canonicalUrl,
        images: metaImageUrl ? [metaImageUrl] : [],
        type: "article",
        locale: locale === "az" ? "az_AZ" : "en_US",
        alternateLocale: locale === "az" ? "en_US" : "az_AZ",
      },
      twitter: {
        card: "summary_large_image",
        title: truncatedTitle,
        description: truncatedDesc,
        images: metaImageUrl ? [metaImageUrl] : [],
      },
    };
  } catch (error) {
    console.error("Error generating metadata:", error);
    return {
      title: "Error",
      description: "Failed to load post details",
      robots: {
        index: false,
      },
    };
  }
}

export const dynamic = "force-dynamic";
