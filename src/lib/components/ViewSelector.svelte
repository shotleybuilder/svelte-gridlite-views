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

<div class="view-selector relative z-50">
	<!-- Trigger Button -->
	<button
		bind:this={trigger}
		type="button"
		on:click={toggleDropdown}
		aria-expanded={open}
		aria-controls={menuId}
		class="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
		class:ring-2={open}
		class:ring-indigo-500={open}
	>
		<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M4 6h16M4 10h16M4 14h16M4 18h16"
			/>
		</svg>
		{#if activeView}
			<span class="font-semibold">{activeView.name}</span>
			{#if $activeViewModified}
				<span class="text-orange-500" title="View has been modified">*</span>
			{/if}
		{:else}
			Saved Views
		{/if}
		<svg
			class="w-4 h-4 transition-transform"
			class:rotate-180={open}
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
		>
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>

	<!-- Dropdown Menu -->
	{#if open}
		<div
			id={menuId}
			class="absolute left-0 mt-2 w-80 bg-white border border-gray-200 rounded-lg shadow-xl z-[100] max-h-96 flex flex-col overflow-hidden"
		>
			{#if $storeError}
				<p class="p-3 text-sm text-red-800 bg-red-50" role="alert">
					Saved views are unavailable: {$storeError.message}
				</p>
			{:else}
				{#if error}
					<p class="px-3 py-2 text-sm text-red-800 bg-red-50 border-b border-red-200" role="alert">
						{error}
					</p>
				{/if}
				<!-- Search -->
				<div class="p-3 border-b border-gray-200 bg-white">
					<div class="relative">
						<svg
							class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400"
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
							class="w-full pl-10 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
						/>
					</div>
				</div>

				<!-- Scrollable Content -->
				<div class="overflow-y-auto flex-1 bg-white" id={listId}>
					<!-- Recent Views -->
					{#if $recentViews.length > 0 && !searchQuery}
						<div class="px-3 py-2 border-b border-gray-200 bg-white">
							<h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
								Recent
							</h3>
							{#each $recentViews as view (view.id)}
								<div
									class="w-full px-3 py-2 rounded-md hover:bg-gray-50 flex items-center justify-between group"
									class:bg-indigo-50={view.id === $activeViewId}
								>
									<button
										type="button"
										on:click={() => selectView(view)}
										class="flex-1 min-w-0 text-left"
									>
										<p class="text-sm font-medium text-gray-900 truncate">{view.name}</p>
										<p class="text-xs text-gray-500">
											Last used: {formatDate(view.lastUsed)}
										</p>
									</button>
									<div class="hidden items-center gap-1 group-hover:flex group-focus-within:flex">
										<button
											type="button"
											on:click={(e) => duplicateView(view, e)}
											class="p-1 hover:bg-blue-100 rounded"
											title="Duplicate"
											aria-label={`Duplicate "${view.name}"`}
										>
											<svg
												class="w-4 h-4 text-blue-600"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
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
											class="p-1 hover:bg-gray-200 rounded"
											title="Rename"
											aria-label={`Rename "${view.name}"`}
										>
											<svg
												class="w-4 h-4 text-gray-600"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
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
											class="p-1 hover:bg-red-100 rounded"
											title="Delete"
											aria-label={`Delete "${view.name}"`}
										>
											<svg
												class="w-4 h-4 text-red-600"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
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
					<div class="px-3 py-2 bg-white">
						<h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
							{searchQuery ? 'Search Results' : 'All Views'}
							{#if !searchQuery}
								<span class="text-gray-400">({$savedViews.length})</span>
							{/if}
						</h3>

						{#if sortedViews.length === 0}
							<div class="py-8 text-center">
								<svg
									class="w-12 h-12 mx-auto text-gray-400 mb-3"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
									/>
								</svg>
								<p class="text-sm text-gray-500">
									{searchQuery ? 'No views found' : 'No saved views yet'}
								</p>
								<p class="text-xs text-gray-400 mt-1">
									{searchQuery ? 'Try a different search' : 'Save your first view to get started'}
								</p>
							</div>
						{:else}
							{#each sortedViews as view (view.id)}
								{#if renamingId === view.id}
									<div class="px-3 py-2 bg-gray-50 rounded-md mb-1">
										<div class="flex items-center gap-2">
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
												class="flex-1 px-2 py-1 text-sm border border-indigo-500 rounded focus:outline-none focus:ring-2 focus:ring-indigo-500"
												use:focusOnMount
											/>
											<button
												type="button"
												on:click={() => confirmRename(view.id)}
												class="p-1 bg-indigo-600 text-white rounded hover:bg-indigo-700"
												title="Save (Enter)"
												aria-label="Save name"
											>
												<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
												class="p-1 bg-gray-400 text-white rounded hover:bg-gray-500"
												title="Cancel (Esc)"
												aria-label="Cancel rename"
											>
												<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
										class="w-full px-3 py-2 rounded-md hover:bg-gray-50 flex items-center justify-between group mb-1"
										class:bg-indigo-50={view.id === $activeViewId}
										class:ring-2={selectedId === view.id}
										class:ring-indigo-400={selectedId === view.id}
									>
										<button
											type="button"
											on:click={() => selectView(view)}
											aria-current={selectedId === view.id ? 'true' : undefined}
											class="flex-1 min-w-0 text-left"
										>
											<p class="text-sm font-medium text-gray-900 truncate">{view.name}</p>
											<div class="flex items-center gap-3 text-xs text-gray-500">
												{#if view.config.filters.length > 0}
													<span>{view.config.filters.length} filters</span>
												{/if}
												{#if view.usageCount > 0}
													<span>{view.usageCount} uses</span>
												{/if}
											</div>
										</button>
										<div class="hidden items-center gap-1 group-hover:flex group-focus-within:flex">
											<button
												type="button"
												on:click={(e) => duplicateView(view, e)}
												class="p-1 hover:bg-blue-100 rounded"
												title="Duplicate"
												aria-label={`Duplicate "${view.name}"`}
											>
												<svg
													class="w-4 h-4 text-blue-600"
													fill="none"
													stroke="currentColor"
													viewBox="0 0 24 24"
												>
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
												class="p-1 hover:bg-gray-200 rounded"
												title="Rename"
												aria-label={`Rename "${view.name}"`}
											>
												<svg
													class="w-4 h-4 text-gray-600"
													fill="none"
													stroke="currentColor"
													viewBox="0 0 24 24"
												>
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
												class="p-1 hover:bg-red-100 rounded"
												title="Delete"
												aria-label={`Delete "${view.name}"`}
											>
												<svg
													class="w-4 h-4 text-red-600"
													fill="none"
													stroke="currentColor"
													viewBox="0 0 24 24"
												>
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
	.rotate-180 {
		transform: rotate(180deg);
	}
</style>
