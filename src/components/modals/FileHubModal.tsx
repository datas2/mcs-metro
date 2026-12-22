import { useRef } from 'react';
import {
  Building2,
  Download,
  FolderOpen,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CityPreset, GameNetworkSave } from '../../../shared/types';
import { formatCurrencyMillions } from '../../utils/geo';
import type { Language } from '../../utils/i18n';

export type FileHubTab = 'saves' | 'new_map';

interface CitySearchCandidate {
  id: string;
  name: string;
  state: string;
  displayName: string;
  lat: number;
  lng: number;
  populationCount?: number;
}

interface FileHubModalProps {
  lang?: Language;
  activeTab: FileHubTab;
  onTabChange: (tab: FileHubTab) => void;
  currentCity: CityPreset;
  cities: CityPreset[];
  savedMaps: GameNetworkSave[];
  citySearchQuery: string;
  onCitySearchQueryChange: (q: string) => void;
  citySearchResults: CitySearchCandidate[];
  isSearchingCity: boolean;
  isBuildingCustomCity: boolean;
  onSearchCity: (e: React.FormEvent) => void;
  onSelectCustomCity: (res: CitySearchCandidate) => void;
  onStartNewCity: (city: CityPreset) => void;
  onSaveNetwork: () => void;
  onLoadSave: (save: GameNetworkSave) => void;
  onDeleteSave: (id: string) => void;
  onExportJson: () => void;
  onExportGeoJson: () => void;
  onImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClose: () => void;
}

export default function FileHubModal({
  lang = 'pt',
  activeTab,
  onTabChange,
  currentCity,
  cities,
  savedMaps,
  citySearchQuery,
  onCitySearchQueryChange,
  citySearchResults,
  isSearchingCity,
  isBuildingCustomCity,
  onSearchCity,
  onSelectCustomCity,
  onStartNewCity,
  onSaveNetwork,
  onLoadSave,
  onDeleteSave,
  onExportJson,
  onExportGeoJson,
  onImportFile,
  onClose,
}: FileHubModalProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <FolderOpen size={16} className="inline-icon" />{' '}
            {lang === 'en' ? 'File & Maps' : 'Arquivo & Mapas'}
          </h2>
          <button className="btn-icon-only" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="dossier-tabs">
          <button
            className={`dossier-tab ${activeTab === 'saves' ? 'active' : ''}`}
            onClick={() => onTabChange('saves')}
          >
            {lang === 'en' ? 'Save, Open & Export' : 'Salvar, Abrir & Exportar'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'new_map' ? 'active' : ''}`}
            onClick={() => onTabChange('new_map')}
          >
            <Building2 size={12} className="inline-icon" />{' '}
            {lang === 'en' ? 'New Map / Search City' : 'Novo Mapa / Buscar Cidade'}
          </button>
        </div>

        {activeTab === 'saves' ? (
          <div className="modal-form">
            <div className="export-import-row">
              <button className="btn btn-xs btn-primary" onClick={onSaveNetwork}>
                <Save size={12} />{' '}
                {lang === 'en' ? 'Save in Browser' : 'Salvar no Navegador'}
              </button>
              <button className="btn btn-xs btn-ghost" onClick={onExportJson}>
                <Download size={12} />{' '}
                {lang === 'en' ? 'Export Game (.json)' : 'Exportar Jogo (.json)'}
              </button>
              <button className="btn btn-xs btn-ghost" onClick={onExportGeoJson}>
                <Download size={12} />{' '}
                {lang === 'en' ? 'Export GeoJSON' : 'Exportar GeoJSON'}
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => importInputRef.current?.click()}
              >
                <Upload size={12} />{' '}
                {lang === 'en' ? 'Import (.json)' : 'Importar (.json)'}
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.mcsmetro.json"
                style={{ display: 'none' }}
                onChange={onImportFile}
              />
            </div>

            {savedMaps.length === 0 ? (
              <p className="muted">
                {lang === 'en' ? (
                  <>
                    No saved maps yet. Click <strong>Save in Browser</strong> or export a
                    `.json` file.
                  </>
                ) : (
                  <>
                    Nenhum mapa salvo ainda. Clique em{' '}
                    <strong>Salvar no Navegador</strong> ou exporte um arquivo `.json`.
                  </>
                )}
              </p>
            ) : (
              <div className="saves-list">
                {savedMaps.map((s) => (
                  <div key={s.id} className="save-item">
                    <div>
                      <strong>{s.name}</strong>
                      <div className="muted">
                        {s.cityName} •{' '}
                        {new Date(s.updatedAt).toLocaleString(
                          lang === 'en' ? 'en-US' : 'pt-BR'
                        )}
                      </div>
                    </div>
                    <div className="save-item-actions">
                      <button
                        className="btn btn-xs btn-primary"
                        onClick={() => onLoadSave(s)}
                      >
                        {lang === 'en' ? 'Load' : 'Carregar'}
                      </button>
                      <button
                        className="btn btn-xs btn-danger"
                        onClick={() => onDeleteSave(s.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="modal-form">
            <form onSubmit={onSearchCity} className="city-search-row">
              <input
                type="text"
                className="text-input"
                placeholder={
                  lang === 'en'
                    ? 'Search any city on OpenStreetMap (e.g. Tokyo, London, Lisbon)...'
                    : 'Buscar qualquer cidade no OpenStreetMap (ex: Sorocaba, Tóquio, Lisboa)...'
                }
                value={citySearchQuery}
                onChange={(e) => onCitySearchQueryChange(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSearchingCity || isBuildingCustomCity}
              >
                <Search size={14} />
                {isSearchingCity
                  ? lang === 'en'
                    ? 'Searching...'
                    : 'Buscando...'
                  : lang === 'en'
                    ? 'Search'
                    : 'Buscar'}
              </button>
            </form>

            {citySearchResults.length > 0 && (
              <div className="city-search-results">
                {citySearchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="city-search-item"
                    disabled={isBuildingCustomCity}
                    onClick={() => onSelectCustomCity(res)}
                  >
                    <strong>
                      {res.name}, {res.state}
                    </strong>
                    <span className="muted">{res.displayName}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="city-grid">
              {cities.map((city) => (
                <button
                  key={city.id}
                  className={`city-card ${currentCity.id === city.id ? 'current' : ''}`}
                  onClick={() => onStartNewCity(city)}
                >
                  <div className="city-card-head">
                    <strong>
                      {city.name}, {city.state}
                    </strong>
                    <span className="city-pop">{city.population}</span>
                  </div>
                  <p className="city-desc">{city.description}</p>
                  <div className="city-budget">
                    {lang === 'en' ? 'Initial budget:' : 'Verba inicial:'}{' '}
                    {formatCurrencyMillions(city.initialBudgetMillions)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
