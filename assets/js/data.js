console.info("[Grand Library] data.js loaded");

export async function fetchLibraryData(client) {
  return Promise.all([
    client.from("books").select("*").order("title"),
    client.from("library_settings").select("settings").eq("id", 1).single()
  ]);
}

export async function fetchReadingSessions(client, bookId) {
  return client
    .from("reading_sessions")
    .select("id, started_at, completed_at")
    .eq("book_id", bookId)
    .order("started_at", { ascending: true });
}

export async function updateBookPageCount(client, bookId, pageCount) {
  return client
    .from("books")
    .update({ pages: String(pageCount) })
    .eq("id", bookId)
    .select()
    .single();
}

export async function completeReadingRecord(client, bookId) {
  return client.rpc("complete_reading", {
    p_book_id: bookId
  });
}

export async function transitionReading(client, bookId, action, pagesRead) {
  return client.rpc("transition_reading", {
    p_book_id: bookId,
    p_action: action,
    p_pages_read: pagesRead
  });
}

export async function upsertBookRecord(client, book) {
  return client
    .from("books")
    .upsert(book)
    .select()
    .single();
}

export async function deleteBookRecord(client, bookId) {
  return client
    .from("books")
    .delete()
    .eq("id", bookId);
}

export async function updateBookCatalogueCategories(client, bookId, categories) {
  return client
    .from("books")
    .update({ catalogue_categories: categories })
    .eq("id", bookId)
    .select()
    .single();
}

export async function updateBookCataloguePublication(client, bookId, publishedDate) {
  return client
    .from("books")
    .update({ catalogue_published_date: publishedDate })
    .eq("id", bookId)
    .select()
    .single();
}

export async function updateBookIdentity(client, bookId, field, value) {
  if (!["title", "author"].includes(field)) {
    throw new Error("Unsupported book identity field.");
  }

  return client
    .from("books")
    .update({ [field]: value })
    .eq("id", bookId)
    .select()
    .single();
}

export async function updateBookClassification(client, bookId, classification) {
  return client
    .from("books")
    .update({
      genre: classification.genre,
      subgenres: classification.subgenres,
      themes: classification.themes
    })
    .eq("id", bookId)
    .select()
    .single();
}
