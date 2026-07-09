export const PUBLICATIONS_QUERY = `#graphql
  query AssemblyPublications($after: String) {
    publications(first: 50, after: $after) {
      nodes { id name }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

export const CATALOG_QUERY = `#graphql
  query AssemblyVariantPage($after: String, $publication: ID!) {
    shop { currencyCode }
    productVariants(first: 50, after: $after, sortKey: ID) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        title
        price
        availableForSale
        inventoryQuantity
        product {
          id
          title
          handle
          status
          publishedOnPublication(publicationId: $publication)
          onlineStoreUrl
          featuredImage {
            url
            altText
          }
        }
        metafield(namespace: "custom", key: "assembly_hardware") { value }
      }
    }
  }
`;

export const LIVE_VARIANTS_QUERY = `#graphql
  query AssemblyLiveVariants($ids: [ID!]!, $publication: ID!) {
    shop { currencyCode }
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        price
        availableForSale
        inventoryQuantity
        product {
          id
          title
          status
          publishedOnPublication(publicationId: $publication)
          onlineStoreUrl
        }
      }
    }
  }
`;
