<script lang="ts">
	import { createEventDispatcher, tick } from 'svelte';
	import type { ViewStoreBundle } from '../types.js';
	import type { SavedView } from '../types.js';
	import { NAME_MAX } from '../db/limits.js';
	import { focusOnMount, uid } from './focus.js';

	export let viewStore: ViewStoreBundle;

	const dispatch = createEventDispatcher<{
		viewSelected: { view: SavedView };
		deleteView: { id: string };
	}>();

	$: ({
		savedViews,
		recentViews,
		activeViewId,
		activeViewModified,
		actions,
		error: storeError
	} = viewStore);

	const menuId = uid('svgv-selector-menu');
	const listId = uid('svgv-selector-list');

	let trigger: HTMLButtonElement | undefined;
	let open = false;
	let searchQuery = '';
	let renamingId: string | null = null;
	let renameValue = '';
	let selectedId: string | null = null;
	let error = '';

	// Filter views based on search
	$: filteredViews = searchQuery
		? $savedViews.filter((v) => v.name.toLowerCase().includes(searchQuery.toLowerCase()))
		: $savedViews;

	// Sort views alphabetically
	$: sortedViews = [...filteredViews].sort((a, b) => a.name.localeCompare(b.name));

	// The highlight is a view id, so it follows the view when the list re-sorts;
	// it clears when the view leaves the list.
	$: if (selectedId && !sortedViews.some((v) => v.id === selectedId)) selectedId = null;

	// Get active view object
	$: activeView = $savedViews.find((v) => v.id === $activeViewId);

	function reset() {
		searchQuery = '';
		renamingId = null;
		selectedId = null;
		error = '';
	}

	function toggleDropdown() {
		open = !open;
		if (!open) reset();
	}

	function closeDropdown(focusTrigger = false) {
		open = false;
		reset();
		if (focusTrigger) tick().then(() => trigger?.focus());
	}

	// Shortcuts live on the search input only, so Enter on any button does
	// that button's job.
	function handleSearchKeydown(event: KeyboardEvent) {
		const ids = sortedViews.map((v) => v.id);
		const at = selectedId ? ids.indexOf(selectedId) : -1;
		switch (event.key) {
			case 'ArrowDown':
				event.preventDefault();
				if (ids.length > 0) selectedId = ids[Math.min(at + 1, ids.length - 1)];
				break;
			case 'ArrowUp':
				event.preventDefault();
				selectedId = at > 0 ? ids[at - 1] : null;
				break;
			case 'Enter': {
				event.preventDefault();
				const view = sortedViews.find((v) => v.id === selectedId);
				if (view) selectView(view);
				break;
			}
		}
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			event.preventDefault();
			closeDropdown(true);
		}
	}

	function message(err: unknown): string {
		return err instanceof Error ? err.message : String(err);
	}

	async function selectView(view: SavedView) {
		error = '';
		try {
			const loaded = await actions.load(view.id);
			if (!loaded) {
				error = 'This view no longer exists';
				return;
			}
			dispatch('viewSelected', { view: loaded });
			closeDropdown();
		} catch (err) {
			error = message(err);
		}
	}

	function startRename(view: SavedView, event: Event) {
		event.stopPropagation();
		error = '';
		renamingId = view.id;
		renameValue = view.name;
	}

	async function confirmRename(id: string) {
		const view = $savedViews.find((v) => v.id === id);
		if (!view) return;

		const trimmedValue = renameValue.trim();
		error = '';
		if (trimmedValue && trimmedValue !== view.name) {
			try {
				await actions.rename(id, trimmedValue);
			} catch (err) {
				// Keep the input open so the name can be corrected
				error = message(err);
				return;
			}
		}

		renamingId = null;
		renameValue = '';
	}

	function cancelRename() {
		renamingId = null;
		renameValue = '';
	}

	async function deleteView(id: string, event: Event) {
		event.stopPropagation();

		const view = $savedViews.find((v) => v.id === id);
		if (!view) return;

		if (confirm(`Delete view "${view.name}"?`)) {
			error = '';
			try {
				await actions.delete(id);
				dispatch('deleteView', { id });
			} catch (err) {
				error = message(err);
			}
		}
	}

	/** `name + suffix`, with the name cut so the whole fits NAME_MAX. */
	function copyName(name: string, n: number): string {
		const suffix = n === 1 ? ' (Copy)' : ` (Copy ${n})`;
		return name.slice(0, NAME_MAX - suffix.length) + suffix;
	}

	async function duplicateView(view: SavedView, event: Event) {
		event.stopPropagation();
		error = '';

		try {
			let duplicateName: string | null = null;
			for (let n = 1; n <= 50; n++) {
				const candidate = copyName(view.name, n);
				if (!(await actions.nameExists(candidate))) {
					duplicateName = candidate;
					break;
				}
			}
			if (!duplicateName) {
				error = `No free name for a copy of "${view.name}"`;
				return;
			}

			await actions.save({
				name: duplicateName,
				description: view.description,
				config: view.config,
				originalQuery: view.originalQuery
			});
		} catch (err) {
			error = message(err);
		}
	}

	function formatDate(timestamp: string): string {
		const date = new Date(timestamp);
		const now = new Date();
		const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

		if (diffDays === 0) return 'Today';
		if (diffDays === 1) return 'Yesterday';
		if (diffDays < 7) return `${diffDays} days ago`;
		if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
		return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
	}

	function handleClickOutside(event: MouseEvent) {
		if (open && !(event.target as Element).closest('.view-selector')) {
			closeDropdown();
		}
	}
</script>

<svelte:window on:click={handleClickOutside} on:keydown={handleWindowKeydown} />

<div class="view-selector vs-root">
	<!-- Trigger Button -->
	<button
		bind:this={trigger}
		type="button"
		on:click={toggleDropdown}
		aria-expanded={open}
		aria-controls={menuId}
		class="vs-trigger"
		class:vs-open={open}
	>
		<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M4 6h16M4 10h16M4 14h16M4 18h16"
			/>
		</svg>
		{#if activeView}
			<span class="vs-active-name">{activeView.name}</span>
			{#if $activeViewModified}
				<span class="vs-modified" title="View has been modified">*</span>
			{/if}
		{:else}
			Saved Views
		{/if}
		<svg
			class="vs-icon vs-chevron"
			class:vs-rotated={open}
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
		>
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>

	<!-- Dropdown Menu -->
	{#if open}
		<div id={menuId} class="vs-menu">
			{#if $storeError}
				<p class="vs-error vs-error-full" role="alert">
					Saved views are unavailable: {$storeError.message}
				</p>
			{:else}
				{#if error}
					<p class="vs-error" role="alert">
						{error}
					</p>
				{/if}
				<!-- Search -->
				<div class="vs-search">
					<div class="vs-search-box">
						<svg
							class="vs-icon vs-search-icon"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
							/>
						</svg>
						<input
							type="text"
							bind:value={searchQuery}
							on:keydown={handleSearchKeydown}
							use:focusOnMount
							aria-label="Search views"
							aria-controls={listId}
							placeholder="Search views..."
							class="vs-search-input"
						/>
					</div>
				</div>

				<!-- Scrollable Content -->
				<div class="vs-scroll" id={listId}>
					<!-- Recent Views -->
					{#if $recentViews.length > 0 && !searchQuery}
						<div class="vs-section vs-section-recent">
							<h3 class="vs-section-title">Recent</h3>
							{#each $recentViews as view (view.id)}
								<div class="vs-row" class:vs-active={view.id === $activeViewId}>
									<button type="button" on:click={() => selectView(view)} class="vs-load">
										<p class="vs-name">{view.name}</p>
										<p class="vs-meta">
											Last used: {formatDate(view.lastUsed)}
										</p>
									</button>
									<div class="vs-actions">
										<button
											type="button"
											on:click={(e) => duplicateView(view, e)}
											class="vs-action vs-action-duplicate"
											title="Duplicate"
											aria-label={`Duplicate "${view.name}"`}
										>
											<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
												/>
											</svg>
										</button>
										<button
											type="button"
											on:click={(e) => startRename(view, e)}
											class="vs-action vs-action-rename"
											title="Rename"
											aria-label={`Rename "${view.name}"`}
										>
											<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
												/>
											</svg>
										</button>
										<button
											type="button"
											on:click={(e) => deleteView(view.id, e)}
											class="vs-action vs-action-delete"
											title="Delete"
											aria-label={`Delete "${view.name}"`}
										>
											<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
												/>
											</svg>
										</button>
									</div>
								</div>
							{/each}
						</div>
					{/if}

					<!-- All Views -->
					<div class="vs-section">
						<h3 class="vs-section-title">
							{searchQuery ? 'Search Results' : 'All Views'}
							{#if !searchQuery}
								<span class="vs-count">({$savedViews.length})</span>
							{/if}
						</h3>

						{#if sortedViews.length === 0}
							<div class="vs-empty">
								<svg class="vs-empty-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
									/>
								</svg>
								<p class="vs-empty-text">
									{searchQuery ? 'No views found' : 'No saved views yet'}
								</p>
								<p class="vs-empty-hint">
									{searchQuery ? 'Try a different search' : 'Save your first view to get started'}
								</p>
							</div>
						{:else}
							{#each sortedViews as view (view.id)}
								{#if renamingId === view.id}
									<div class="vs-rename">
										<div class="vs-rename-row">
											<input
												type="text"
												bind:value={renameValue}
												on:keydown={(e) => {
													if (e.key === 'Enter') {
														e.preventDefault();
														confirmRename(view.id);
													}
													if (e.key === 'Escape') {
														e.preventDefault();
														e.stopPropagation();
														cancelRename();
													}
												}}
												aria-label={`New name for "${view.name}"`}
												class="vs-rename-input"
												use:focusOnMount
											/>
											<button
												type="button"
												on:click={() => confirmRename(view.id)}
												class="vs-rename-btn vs-rename-save"
												title="Save (Enter)"
												aria-label="Save name"
											>
												<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M5 13l4 4L19 7"
													/>
												</svg>
											</button>
											<button
												type="button"
												on:click={cancelRename}
												class="vs-rename-btn vs-rename-cancel"
												title="Cancel (Esc)"
												aria-label="Cancel rename"
											>
												<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M6 18L18 6M6 6l12 12"
													/>
												</svg>
											</button>
										</div>
									</div>
								{:else}
									<div
										class="vs-row"
										class:vs-active={view.id === $activeViewId}
										class:vs-highlighted={selectedId === view.id}
									>
										<button
											type="button"
											on:click={() => selectView(view)}
											aria-current={selectedId === view.id ? 'true' : undefined}
											class="vs-load"
										>
											<p class="vs-name">{view.name}</p>
											<div class="vs-meta vs-meta-row">
												{#if view.config.filters.length > 0}
													<span>{view.config.filters.length} filters</span>
												{/if}
												{#if view.usageCount > 0}
													<span>{view.usageCount} uses</span>
												{/if}
											</div>
										</button>
										<div class="vs-actions">
											<button
												type="button"
												on:click={(e) => duplicateView(view, e)}
												class="vs-action vs-action-duplicate"
												title="Duplicate"
												aria-label={`Duplicate "${view.name}"`}
											>
												<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
													/>
												</svg>
											</button>
											<button
												type="button"
												on:click={(e) => startRename(view, e)}
												class="vs-action vs-action-rename"
												title="Rename"
												aria-label={`Rename "${view.name}"`}
											>
												<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
													/>
												</svg>
											</button>
											<button
												type="button"
												on:click={(e) => deleteView(view.id, e)}
												class="vs-action vs-action-delete"
												title="Delete"
												aria-label={`Delete "${view.name}"`}
											>
												<svg class="vs-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
													/>
												</svg>
											</button>
										</div>
									</div>
								{/if}
							{/each}
						{/if}
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* Colours read svelte-gridlite-kit's --gl-* tokens (#5); the fallbacks
	   are the 0.2 look, so a light app that sets none sees no change. */
	.vs-root {
		position: relative;
		z-index: 50;
		display: inline-block;
		font-size: 0.875rem;
		line-height: 1.25rem;
	}

	.vs-icon {
		flex-shrink: 0;
		width: 1rem;
		height: 1rem;
	}

	.vs-trigger {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
		font: inherit;
		font-weight: 500;
		color: var(--gl-text-secondary, #374151);
		background: var(--gl-bg, #ffffff);
		border: 1px solid var(--gl-border-strong, #d1d5db);
		border-radius: 0.375rem;
		cursor: pointer;
	}

	.vs-trigger:hover {
		background: var(--gl-bg-subtle, #f9fafb);
	}

	.vs-trigger:focus-visible,
	.vs-trigger.vs-open {
		outline: none;
		box-shadow: 0 0 0 2px var(--gl-accent, #6366f1);
	}

	.vs-active-name {
		font-weight: 600;
	}

	.vs-modified {
		color: var(--gl-warning, #f97316);
	}

	.vs-chevron {
		transition: transform 150ms;
	}

	.vs-rotated {
		transform: rotate(180deg);
	}

	.vs-menu {
		position: absolute;
		left: 0;
		z-index: 100;
		display: flex;
		flex-direction: column;
		width: 20rem;
		max-height: 24rem;
		margin-top: 0.5rem;
		overflow: hidden;
		color: var(--gl-text, #111827);
		background: var(--gl-bg, #ffffff);
		border: 1px solid var(--gl-border, #e5e7eb);
		border-radius: 0.5rem;
		box-shadow:
			0 20px 25px -5px rgb(0 0 0 / 0.1),
			0 8px 10px -6px rgb(0 0 0 / 0.1);
	}

	.vs-error {
		margin: 0;
		padding: 0.5rem 0.75rem;
		color: var(--gl-danger, #991b1b);
		background: var(--gl-danger-soft, #fef2f2);
		border-bottom: 1px solid var(--gl-danger-border, #fecaca);
	}

	.vs-error-full {
		padding: 0.75rem;
		border-bottom: none;
	}

	.vs-search {
		padding: 0.75rem;
		border-bottom: 1px solid var(--gl-border, #e5e7eb);
	}

	.vs-search-box {
		position: relative;
	}

	.vs-search-icon {
		position: absolute;
		top: 50%;
		left: 0.75rem;
		transform: translateY(-50%);
		color: var(--gl-text-subtle, #9ca3af);
		pointer-events: none;
	}

	.vs-search-input {
		box-sizing: border-box;
		width: 100%;
		padding: 0.5rem 0.75rem 0.5rem 2.5rem;
		font: inherit;
		color: var(--gl-text, #111827);
		background: var(--gl-bg, #ffffff);
		border: 1px solid var(--gl-border-strong, #d1d5db);
		border-radius: 0.375rem;
	}

	.vs-search-input::placeholder {
		color: var(--gl-text-subtle, #9ca3af);
	}

	.vs-search-input:focus,
	.vs-rename-input:focus {
		outline: none;
		box-shadow: 0 0 0 2px var(--gl-accent, #6366f1);
	}

	.vs-scroll {
		flex: 1;
		overflow-y: auto;
	}

	.vs-section {
		padding: 0.5rem 0.75rem;
	}

	.vs-section-recent {
		border-bottom: 1px solid var(--gl-border, #e5e7eb);
	}

	.vs-section-title {
		margin: 0 0 0.5rem;
		font-size: 0.75rem;
		line-height: 1rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--gl-text-muted, #6b7280);
	}

	.vs-count {
		color: var(--gl-text-subtle, #9ca3af);
	}

	.vs-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.25rem;
		padding: 0.5rem 0.75rem;
		border-radius: 0.375rem;
	}

	.vs-row:hover {
		background: var(--gl-bg-subtle, #f9fafb);
	}

	.vs-row.vs-active {
		background: var(--gl-accent-soft, #eef2ff);
	}

	.vs-row.vs-highlighted {
		box-shadow: inset 0 0 0 2px var(--gl-accent-border, #818cf8);
	}

	.vs-load {
		flex: 1;
		min-width: 0;
		padding: 0;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: none;
		cursor: pointer;
	}

	.vs-name {
		margin: 0;
		overflow: hidden;
		font-weight: 500;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--gl-text, #111827);
	}

	.vs-meta {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1rem;
		color: var(--gl-text-muted, #6b7280);
	}

	.vs-meta-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	/* Row actions: shown on hover, and while focus is inside the row. */
	.vs-actions {
		display: none;
		align-items: center;
		gap: 0.25rem;
	}

	.vs-row:hover .vs-actions,
	.vs-row:focus-within .vs-actions {
		display: flex;
	}

	.vs-action {
		display: inline-flex;
		padding: 0.25rem;
		background: none;
		border: none;
		border-radius: 0.25rem;
		cursor: pointer;
	}

	.vs-action-duplicate {
		color: var(--gl-accent, #2563eb);
	}

	.vs-action-duplicate:hover {
		background: var(--gl-accent-soft, #dbeafe);
	}

	.vs-action-rename {
		color: var(--gl-text-secondary, #4b5563);
	}

	.vs-action-rename:hover {
		background: var(--gl-bg-emphasis, #e5e7eb);
	}

	.vs-action-delete {
		color: var(--gl-danger, #dc2626);
	}

	.vs-action-delete:hover {
		background: var(--gl-danger-soft, #fee2e2);
	}

	.vs-action:focus-visible,
	.vs-load:focus-visible,
	.vs-rename-btn:focus-visible {
		outline: 2px solid var(--gl-accent, #6366f1);
		outline-offset: 1px;
	}

	.vs-empty {
		padding: 2rem 0;
		text-align: center;
	}

	.vs-empty-icon {
		display: block;
		width: 3rem;
		height: 3rem;
		margin: 0 auto 0.75rem;
		color: var(--gl-text-subtle, #9ca3af);
	}

	.vs-empty-text {
		margin: 0;
		color: var(--gl-text-muted, #6b7280);
	}

	.vs-empty-hint {
		margin: 0.25rem 0 0;
		font-size: 0.75rem;
		line-height: 1rem;
		color: var(--gl-text-subtle, #9ca3af);
	}

	.vs-rename {
		margin-bottom: 0.25rem;
		padding: 0.5rem 0.75rem;
		background: var(--gl-bg-subtle, #f9fafb);
		border-radius: 0.375rem;
	}

	.vs-rename-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.vs-rename-input {
		flex: 1;
		min-width: 0;
		padding: 0.25rem 0.5rem;
		font: inherit;
		color: var(--gl-text, #111827);
		background: var(--gl-bg, #ffffff);
		border: 1px solid var(--gl-accent, #6366f1);
		border-radius: 0.25rem;
	}

	.vs-rename-btn {
		display: inline-flex;
		padding: 0.25rem;
		color: var(--gl-on-accent, #ffffff);
		border: none;
		border-radius: 0.25rem;
		cursor: pointer;
	}

	.vs-rename-save {
		background: var(--gl-accent, #4f46e5);
	}

	.vs-rename-save:hover {
		background: var(--gl-accent-hover, #4338ca);
	}

	.vs-rename-cancel {
		background: var(--gl-text-subtle, #9ca3af);
	}

	.vs-rename-cancel:hover {
		background: var(--gl-text-muted, #6b7280);
	}
</style>
