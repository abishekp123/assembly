export const CATALOG_QUERY = `#graphql
  query AssemblyVariantPage($after: String) {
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
  query AssemblyLiveVariants($ids: [ID!]!) {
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
          onlineStoreUrl
        }
      }
    }
  }
`;
