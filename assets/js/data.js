console.info("[Grand Library] data.js loaded");

export async function fetchLibraryData(client) {
  return Promise.all([
    client.from("books").select("*").order("title"),
    client.from("library_settings").select("settings").eq("id", 1).single()
  ]);
}

export async function fetchAllReadingSessions(client) {
  const pageSize = 1000;
  const sessions = [];
  let from = 0;

  while (true) {
    const { data, error } = await client
      .from("reading_sessions")
      .select("id, book_id, started_at, completed_at, outcome, started_by")
      .order("started_at", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) return { data: null, error };
    sessions.push(...(data || []));

    if (!data || data.length < pageSize) break;
    from += pageSize;
  }

  return { data: sessions, error: null };
}

export async function fetchAllHistoricalReadingRecords(client) {
  const pageSize = 1000;
  const records = [];
  let from = 0;

  while (true) {
    const { data, error } = await client
      .from("historical_reading_records")
      .select("id, book_id, completed_on, date_precision")
      .order("completed_on", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) return { data: null, error };
    records.push(...(data || []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }

  return { data: records, error: null };
}

export async function fetchAllAnnualReadingGoals(client) {
  const pageSize = 1000;
  const goals = [];
  let from = 0;

  while (true) {
    const { data, error } = await client
      .from("annual_reading_goals")
      .select("id, year, goal_type, target_value, book_id, created_at, updated_by")
      .order("year", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) return { data: null, error };
    goals.push(...(data || []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }

  return { data: goals, error: null };
}

export async function fetchLibraryBackupData(client) {
  const [
    booksResult,
    settingsResult,
    sessionsResult,
    progressResult,
    historicalResult,
    goalsResult,
    preferencesResult
  ] = await Promise.all([
    client.from("books").select("*").order("title"),
    client.from("library_settings").select("settings").eq("id", 1).single(),
    fetchAllReadingSessions(client),
    fetchAllReadingProgressLogs(client),
    fetchAllHistoricalReadingRecords(client),
    fetchAllAnnualReadingGoals(client),
    fetchLibraryDashboardPreferences(client)
  ]);

  const failedResult = [
    booksResult,
    settingsResult,
    sessionsResult,
    progressResult,
    historicalResult,
    goalsResult,
    preferencesResult
  ].find(result => result?.error);

  if (failedResult) return { data: null, error: failedResult.error };

  return {
    data: {
      books: booksResult.data || [],
      settings: settingsResult.data?.settings || {},
      readingSessions: sessionsResult.data || [],
      readingProgressLogs: progressResult.data || [],
      historicalReadingRecords: historicalResult.data || [],
      annualReadingGoals: goalsResult.data || [],
      dashboardPreferences: preferencesResult.data?.preferences || {}
    },
    error: null
  };
}

export async function fetchAnnualReadingGoals(client, year) {
  return client
    .from("annual_reading_goals")
    .select("id, year, goal_type, target_value, book_id")
    .eq("year", year)
    .order("created_at", { ascending: true });
}

export async function createAnnualReadingGoal(client, year, goal, userId) {
  return client
    .from("annual_reading_goals")
    .insert({
      year,
      goal_type: goal.goalType,
      target_value: goal.targetValue,
      book_id: goal.bookId || null,
      updated_by: userId
    })
    .select("id, year, goal_type, target_value, book_id")
    .single();
}

export async function updateAnnualReadingGoal(client, goalId, goal, userId) {
  return client
    .from("annual_reading_goals")
    .update({
      goal_type: goal.goalType,
      target_value: goal.targetValue,
      book_id: goal.bookId || null,
      updated_by: userId
    })
    .eq("id", goalId)
    .select("id, year, goal_type, target_value, book_id")
    .single();
}

export async function deleteAnnualReadingGoal(client, goalId) {
  return client
    .from("annual_reading_goals")
    .delete()
    .eq("id", goalId);
}

export async function fetchAllReadingProgressLogs(client) {
  const pageSize = 1000;
  const logs = [];
  let from = 0;

  while (true) {
    const { data, error } = await client
      .from("reading_progress_logs")
      .select("id, book_id, reading_session_id, pages_before, pages_after, pages_delta, created_at, updated_by")
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) return { data: null, error };
    logs.push(...(data || []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }

  return { data: logs, error: null };
}

export async function fetchBookReadingProgressLogs(client, bookId) {
  return client
    .from("reading_progress_logs")
    .select("id, book_id, reading_session_id, pages_before, pages_after, pages_delta, created_at, updated_by")
    .eq("book_id", bookId)
    .order("created_at", { ascending: true });
}

export async function fetchReadingSessions(client, bookId) {
  return client
    .from("reading_sessions")
    .select("id, started_at, completed_at, outcome")
    .eq("book_id", bookId)
    .order("started_at", { ascending: true });
}

export async function fetchHistoricalReadingRecords(client, bookId) {
  return client
    .from("historical_reading_records")
    .select("id, book_id, completed_on, date_precision, created_at")
    .eq("book_id", bookId)
    .order("completed_on", { ascending: false });
}

export async function createHistoricalReadingRecord(client, bookId, completedOn, datePrecision, userId) {
  return client
    .from("historical_reading_records")
    .insert({
      book_id: bookId,
      completed_on: completedOn,
      date_precision: datePrecision,
      recorded_by: userId
    })
    .select("id, book_id, completed_on, date_precision, created_at")
    .single();
}

export async function deleteHistoricalReadingRecord(client, recordId) {
  return client
    .from("historical_reading_records")
    .delete()
    .eq("id", recordId);
}

export async function updateBookPageCount(client, bookId, pageCount) {
  return client.rpc("update_book_page_count", {
    p_book_id: bookId,
    p_page_count: pageCount
  });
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

export async function saveBookRecord(client, book) {
  return client.rpc("save_book_record_with_isbn", {
    p_book: book
  });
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


export async function fetchLibraryDashboardPreferences(client) {
  return client.from("library_dashboard_preferences")
    .select("preferences")
    .eq("id", 1)
    .single();
}

export async function saveLibraryDashboardPreferences(client, preferences) {
  return client.from("library_dashboard_preferences")
    .update({ preferences })
    .eq("id", 1)
    .select("preferences")
    .single();
}
