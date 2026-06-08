export const CATALOG_QUERY = `#graphql
  query AssemblyVariantPage($after: String) {
    shop { currencyCode }
    productVariants(first: 50, after: $after, sortKey: ID) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        price
        availableForSale
        product { id status onlineStoreUrl }
        metafield(namespace: "custom", key: "assembly_hardware") { value }
      }
    }
  }
`;
