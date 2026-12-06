export type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  organization: string | null;
  role: string;
  created_at: string;
  updated_at: string;
};

export type ProjectRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  is_archived: boolean;
  last_opened_at: string;
  created_at: string;
  updated_at: string;
};

export type ChassisParametersRow = {
  id: string;
  project_id: string;
  length_mm: number;
  width_mm: number;
  wheelbase_mm: number;
  track_f_mm: number;
  track_r_mm: number;
  oh_f_mm: number;
  oh_r_mm: number;
  created_at: string;
  updated_at: string;
};

export type ComponentRow = {
  id: string;
  project_id: string;
  name: string;
  mass_kg: number;
  x_mm: number;
  y_mm: number;
  color: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type SimulationResultRow = {
  id: string;
  project_id: string;
  solver_mode: string;
  total_mass_kg: number;
  total_weight_n: number;
  cg_x_mm: number;
  cg_y_mm: number;
  front_force_n: number;
  rear_force_n: number;
  front_pct: number;
  rear_pct: number;
  fl_n: number;
  fr_n: number;
  rl_n: number;
  rr_n: number;
  fl_pct: number;
  fr_pct: number;
  rl_pct: number;
  rr_pct: number;
  is_equilibrium_valid: boolean;
  error_force_n: number;
  error_pct: number;
  warning_message: string | null;
  created_at: string;
};

export type ReportMimeType = 'application/pdf' | 'text/csv';

export type ReportRow = {
  id: string;
  project_id: string;
  simulation_result_id: string | null;
  report_code: string;
  title: string;
  export_format: 'csv' | 'pdf_print' | 'snapshot';
  prepared_by: string | null;
  reviewed_by: string | null;
  snapshot_json: Record<string, unknown>;
  storage_path: string | null;
  file_name: string | null;
  file_size: number | null;
  mime_type: ReportMimeType | null;
  storage_bucket: string | null;
  created_at: string;
};

export type NotificationType = 'success' | 'info' | 'warning' | 'error';
export type NotificationCategory = 'project' | 'simulation' | 'report' | 'security' | 'system';

export type NotificationRow = {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  category: NotificationCategory;
  is_read: boolean;
  link: string | null;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          organization?: string | null;
          role?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string | null;
          organization?: string | null;
        };
        Relationships: [];
      };
      projects: {
        Row: ProjectRow;
        Insert: {
          id?: string;
          user_id?: string;
          name: string;
          description?: string | null;
          is_archived?: boolean;
          last_opened_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          description?: string | null;
          is_archived?: boolean;
          last_opened_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      chassis_parameters: {
        Row: ChassisParametersRow;
        Insert: {
          id?: string;
          project_id: string;
          length_mm: number;
          width_mm: number;
          wheelbase_mm: number;
          track_f_mm: number;
          track_r_mm: number;
          oh_f_mm?: number;
          oh_r_mm?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          length_mm?: number;
          width_mm?: number;
          wheelbase_mm?: number;
          track_f_mm?: number;
          track_r_mm?: number;
          oh_f_mm?: number;
          oh_r_mm?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      components: {
        Row: ComponentRow;
        Insert: {
          id?: string;
          project_id: string;
          name: string;
          mass_kg?: number;
          x_mm?: number;
          y_mm?: number;
          color?: string;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          mass_kg?: number;
          x_mm?: number;
          y_mm?: number;
          color?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      simulation_results: {
        Row: SimulationResultRow;
        Insert: Omit<SimulationResultRow, 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<SimulationResultRow, 'id' | 'project_id' | 'created_at'>>;
        Relationships: [];
      };
      reports: {
        Row: ReportRow;
        Insert: Omit<
          ReportRow,
          | 'id'
          | 'created_at'
          | 'storage_path'
          | 'file_name'
          | 'file_size'
          | 'mime_type'
          | 'storage_bucket'
        > & {
          id?: string;
          storage_path?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          mime_type?: ReportMimeType | null;
          storage_bucket?: string | null;
          created_at?: string;
        };
        Update: Partial<Omit<ReportRow, 'id' | 'project_id' | 'created_at'>>;
        Relationships: [];
      };
      notifications: {
        Row: NotificationRow;
        Insert: {
          id?: string;
          user_id?: string;
          title: string;
          message: string;
          type: NotificationType;
          category: NotificationCategory;
          is_read?: boolean;
          link?: string | null;
          created_at?: string;
        };
        Update: {
          is_read?: boolean;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
